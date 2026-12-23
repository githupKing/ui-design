package billingworker

import (
	"context"
	"errors"
	"os"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"example.com/design-workbench/server/internal/model"
	"example.com/design-workbench/server/internal/payments"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

type fakeGateway struct {
	app, seller                                   string
	payment                                       payments.Result
	queryErr, closeErr, refundErr, refundQueryErr error
	refundAnswer                                  payments.RefundResult
	queries, closes, refunds, refundQueries       int
	requestIDs                                    []string
}

func (g *fakeGateway) Identity() (string, string) { return g.app, g.seller }
func (g *fakeGateway) Query(context.Context, string) (payments.Result, error) {
	g.queries++
	return g.payment, g.queryErr
}
func (g *fakeGateway) Close(context.Context, string, string) error { g.closes++; return g.closeErr }
func (g *fakeGateway) Refund(_ context.Context, _ string, _ string, key string, _ int64) (payments.RefundResult, error) {
	g.refunds++
	g.requestIDs = append(g.requestIDs, key)
	return g.refundAnswer, g.refundErr
}
func (g *fakeGateway) QueryRefund(context.Context, string, string, string, int64) (payments.RefundResult, error) {
	g.refundQueries++
	return g.refundAnswer, g.refundQueryErr
}
func workerDB(t *testing.T) (*model.Workbench, []uuid.UUID, *fakeGateway) {
	t.Helper()
	dsn := os.Getenv("DESIGN_TEST_POSTGRES_DSN")
	if dsn == "" {
		t.Skip("set DESIGN_TEST_POSTGRES_DSN")
	}
	db, e := model.OpenPostgres(dsn, 8, 2)
	if e != nil {
		t.Fatal(e)
	}
	ids := []uuid.UUID{uuid.New(), uuid.New()}
	r := &model.Workbench{DB: db.DB, BillingAdmins: map[uuid.UUID]bool{ids[1]: true}}
	for _, id := range ids {
		if e = r.CreateUser(context.Background(), &model.User{ID: id, Email: id.String() + "@billing-worker.integration.test", DisplayName: "Worker test", PasswordHash: "test-only"}); e != nil {
			t.Fatal(e)
		}
	}
	t.Cleanup(func() {
		for _, q := range []*gorm.DB{r.DB.Where("actor_user_id IN ?", ids).Delete(&model.AuditEvent{}), r.DB.Where("user_id IN ?", ids).Delete(&model.PaymentOrder{}), r.DB.Where("id IN ?", ids).Delete(&model.User{})} {
			if q.Error != nil {
				t.Error(q.Error)
			}
		}
		db.Close()
	})
	return r, ids, &fakeGateway{app: "test-" + uuid.NewString(), seller: "test-seller"}
}
func TestOrderReconciliationIntegration(t *testing.T) {
	r, ids, g := workerDB(t)
	w := Worker{Store: r, Gateway: g}
	ctx := context.Background()
	must := func(e error) {
		t.Helper()
		if e != nil {
			t.Fatal(e)
		}
	}
	order, e := r.CreateOrder(ctx, ids[0], uuid.New(), "personal", g.app, g.seller)
	must(e)
	var job model.BillingJob
	must(r.DB.First(&job, "order_id=? AND kind='order'", order.ID).Error)
	run := func() {
		t.Helper()
		must(r.DB.Model(&model.BillingJob{}).Where("id=?", job.ID).Updates(map[string]any{"status": "queued", "next_run_at": time.Now().Add(-time.Minute)}).Error)
		worked, e := w.RunOne(ctx)
		must(e)
		if !worked {
			t.Fatal("due job missing")
		}
		must(r.DB.First(&job, "id=?", job.ID).Error)
	}
	g.queryErr = payments.ErrUnavailable
	run()
	if job.Status != "queued" || job.Failures != 1 {
		t.Fatal("temporary failure not retried")
	}
	must(r.DB.Model(&model.PaymentOrder{}).Where("id=?", order.ID).Update("expires_at", time.Now().Add(-2*time.Minute)).Error)
	run()
	current, e := r.Order(ctx, ids[0], order.ID)
	must(e)
	if current.Status != "pending" {
		t.Fatal("unverified expiry closed order")
	}
	g.queryErr = nil
	g.payment = payments.Result{OrderID: payments.TradeID(uuid.NewString()), AppID: g.app, SellerID: g.seller, TradeNo: uuid.NewString(), Amount: 9900, Status: "TRADE_SUCCESS"}
	run()
	if job.Status != "paused" {
		t.Fatal("mismatched order not paused")
	}
	must(r.ScheduleOrderQuery(ctx, ids[0], order.ID))
	must(r.DB.First(&job, "id=?", job.ID).Error)
	if job.Status != "paused" {
		t.Fatal("buyer resumed an unverified task")
	}
	must(r.DB.Model(&job).Update("updated_at", time.Now().Add(-time.Minute)).Error)
	must(r.RetryBillingJob(ctx, ids[1], order.ID, job.ID))
	g.queryErr = payments.ErrNotFound
	run()
	current, e = r.Order(ctx, ids[0], order.ID)
	must(e)
	if current.Status != "closed" || job.Status != "queued" {
		t.Fatal("verified missing order not closed/revisited")
	}
	g.queryErr = nil
	g.payment.OrderID = payments.TradeID(order.ID.String())
	run()
	current, e = r.Order(ctx, ids[0], order.ID)
	must(e)
	if current.Status != "paid" || job.Status != "done" {
		t.Fatal("late payment was lost")
	}
	state, e := r.Billing(ctx, ids[0])
	must(e)
	expiry := state.Subscription.ExpiresAt
	run()
	state, e = r.Billing(ctx, ids[0])
	must(e)
	if !expiry.Equal(state.Subscription.ExpiresAt) {
		t.Fatal("repeated job extended subscription")
	}
	// The provider may report a payment racing an attempted timeout close.
	next, e := r.CreateOrder(ctx, ids[0], uuid.New(), "personal", g.app, g.seller)
	must(e)
	job = model.BillingJob{}
	must(r.DB.First(&job, "order_id=? AND kind='order'", next.ID).Error)
	must(r.DB.Model(&model.PaymentOrder{}).Where("id=?", next.ID).Update("expires_at", time.Now().Add(-2*time.Minute)).Error)
	g.payment.OrderID = payments.TradeID(next.ID.String())
	g.payment.TradeNo = uuid.NewString()
	g.payment.Status = "WAIT_BUYER_PAY"
	g.closeErr = &payments.ProviderError{Code: "ACQ.TRADE_STATUS_ERROR"}
	run()
	current, e = r.Order(ctx, ids[0], next.ID)
	must(e)
	if current.Status != "pending" || g.closes != 1 {
		t.Fatal("failed close treated as closed")
	}
	g.payment.Status = "TRADE_SUCCESS"
	run()
	current, e = r.Order(ctx, ids[0], next.ID)
	must(e)
	if current.Status != "paid" {
		t.Fatal("close/payment race lost payment")
	}
}

func TestRefundTimeoutRecoveryIntegration(t *testing.T) {
	r, ids, g := workerDB(t)
	w := Worker{Store: r, Gateway: g}
	ctx := context.Background()
	must := func(e error) {
		t.Helper()
		if e != nil {
			t.Fatal(e)
		}
	}
	order, e := r.CreateOrder(ctx, ids[0], uuid.New(), "company", g.app, g.seller)
	must(e)
	paid := payments.Result{OrderID: payments.TradeID(order.ID.String()), AppID: g.app, SellerID: g.seller, TradeNo: uuid.NewString(), Amount: 59900, Status: "TRADE_SUCCESS"}
	must(r.ApplyPayment(ctx, paid))
	must(r.RequestRefund(ctx, ids[0], order.ID, uuid.New(), "退款超时恢复测试申请"))
	var refund model.PaymentRefund
	must(r.DB.First(&refund, "order_id=?", order.ID).Error)
	must(r.DecideRefund(ctx, ids[1], order.ID, refund.ID, uuid.New(), "approve", "核实订单后批准全额退款"))
	var job model.BillingJob
	must(r.DB.First(&job, "refund_id=?", refund.ID).Error)
	run := func() {
		t.Helper()
		must(r.DB.Model(&model.BillingJob{}).Where("order_id=?", order.ID).Update("next_run_at", time.Now().Add(time.Hour)).Error)
		must(r.DB.Model(&model.BillingJob{}).Where("id=?", job.ID).Updates(map[string]any{"status": "queued", "next_run_at": time.Now().Add(-time.Minute)}).Error)
		worked, e := w.RunOne(ctx)
		must(e)
		if !worked {
			t.Fatal("refund task not run")
		}
		must(r.DB.First(&job, "id=?", job.ID).Error)
	}
	g.refundErr = payments.ErrUnavailable
	run()
	must(r.DB.First(&refund, "id=?", refund.ID).Error)
	if refund.Status != "processing" || refund.SubmittedAt == nil || g.refunds != 1 {
		t.Fatal("submission not recorded before timeout")
	}
	state, e := r.Billing(ctx, ids[0])
	must(e)
	if !state.Active {
		t.Fatal("uncertain refund removed rights")
	}
	must(r.DB.Model(&refund).Update("submitted_at", time.Now().Add(-time.Minute)).Error)
	g.refundQueryErr = payments.ErrRefundNotFound
	g.refundErr = nil
	g.refundAnswer = payments.RefundResult{OrderID: paid.OrderID, TradeNo: paid.TradeNo, AppID: paid.AppID, SellerID: paid.SellerID, RequestID: payments.TradeID(refund.ID.String()), Amount: paid.Amount, Success: false}
	run()
	if g.refunds != 2 || g.requestIDs[0] != g.requestIDs[1] || g.refundQueries != 1 {
		t.Fatal("uncertain refund changed provider key or skipped query")
	}
	// The second request was accepted, but not yet confirmed; the next process
	// uses only the query and applies its affirmative result exactly once.
	g.refundQueryErr = nil
	g.refundAnswer.Success = true
	run()
	if g.refunds != 2 || job.Status != "done" {
		t.Fatal("confirmation resubmitted money")
	}
	must(r.DB.First(&refund, "id=?", refund.ID).Error)
	state, e = r.Billing(ctx, ids[0])
	must(e)
	if refund.Status != "succeeded" || state.Active || state.TeamLimit != 0 {
		t.Fatal("verified refund did not revoke exactly its rights")
	}
	run()
	if g.refunds != 2 {
		t.Fatal("terminal refund resubmitted")
	}
}

func TestBillingLeaseAndPauseIntegration(t *testing.T) {
	r, ids, g := workerDB(t)
	ctx := context.Background()
	must := func(e error) {
		t.Helper()
		if e != nil {
			t.Fatal(e)
		}
	}
	order, e := r.CreateOrder(ctx, ids[0], uuid.New(), "personal", g.app, g.seller)
	must(e)
	must(r.DB.Model(&model.BillingJob{}).Where("order_id=?", order.ID).Update("next_run_at", time.Now().Add(-time.Minute)).Error)
	var claimed atomic.Int32
	var first model.BillingJob
	var mu sync.Mutex
	var wg sync.WaitGroup
	errs := make(chan error, 12)
	for i := 0; i < 12; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			j, e := r.ClaimBillingJob(ctx, g.app, g.seller)
			if e == nil {
				claimed.Add(1)
				mu.Lock()
				first = j
				mu.Unlock()
			} else if !errors.Is(e, gorm.ErrRecordNotFound) {
				errs <- e
			}
		}()
	}
	wg.Wait()
	close(errs)
	for e := range errs {
		must(e)
	}
	if claimed.Load() != 1 {
		t.Fatal("job claimed more than once")
	}
	must(r.DB.Model(&model.BillingJob{}).Where("id=?", first.ID).Update("lease_until", time.Now().Add(-time.Minute)).Error)
	second, e := r.ClaimBillingJob(ctx, g.app, g.seller)
	must(e)
	if first.LeaseToken == nil || second.LeaseToken == nil || *first.LeaseToken == *second.LeaseToken {
		t.Fatal("recovery did not change lease")
	}
	must(r.FinishBillingJob(ctx, first, "stale", "", 0, false))
	var current model.BillingJob
	must(r.DB.First(&current, "id=?", first.ID).Error)
	if current.Status != "processing" || current.Attempts != 2 {
		t.Fatal("stale finish clobbered recovered attempt")
	}
	must(r.DB.Model(&current).Update("failures", 11).Error)
	must(r.FinishBillingJob(ctx, second, "retry", "PROVIDER_UNAVAILABLE", time.Minute, false))
	must(r.DB.First(&current, "id=?", first.ID).Error)
	if current.Status != "paused" || current.Failures != 12 {
		t.Fatal("failed task not paused after limit")
	}
	var count int64
	must(r.DB.Model(&model.BillingJobRun{}).Where("job_id=?", first.ID).Count(&count).Error)
	if count != 1 {
		t.Fatal("stale completion wrote history")
	}
}

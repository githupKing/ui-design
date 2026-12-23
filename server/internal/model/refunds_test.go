package model

import (
	"context"
	"example.com/design-workbench/server/internal/payments"
	"github.com/google/uuid"
	"sync"
	"testing"
	"time"
)

func TestRefundLedgerIntegration(t *testing.T) {
	r, ids := operationsDB(t)
	ctx := context.Background()
	user, outsider, admin := ids[0], ids[1], ids[2]
	r.BillingAdmins = map[uuid.UUID]bool{admin: true}
	must := func(e error) {
		t.Helper()
		if e != nil {
			t.Fatal(e)
		}
	}
	deny := func(e error) {
		t.Helper()
		if e == nil {
			t.Fatal("unsafe refund accepted")
		}
	}
	parallel := func(run func() error) {
		t.Helper()
		var wg sync.WaitGroup
		errs := make(chan error, 8)
		for i := 0; i < 8; i++ {
			wg.Add(1)
			go func() { defer wg.Done(); errs <- run() }()
		}
		wg.Wait()
		close(errs)
		for e := range errs {
			must(e)
		}
	}
	purchase := func(plan string) PaymentOrder {
		o, e := r.CreateOrder(ctx, user, uuid.New(), plan, "refund-app", "refund-seller")
		must(e)
		must(r.ApplyPayment(ctx, payments.Result{OrderID: payments.TradeID(o.ID.String()), AppID: o.AppID, SellerID: o.SellerID, TradeNo: uuid.NewString(), Amount: o.Amount, Status: "TRADE_SUCCESS"}))
		o, e = r.Order(ctx, user, o.ID)
		must(e)
		return o
	}
	personal := purchase("personal")
	personalState, e := r.Billing(ctx, user)
	must(e)
	company := purchase("company")
	var companyGrant SubscriptionGrant
	must(r.DB.First(&companyGrant, "order_id=?", company.ID).Error)
	teams := []Team{}
	for i := 0; i < 4; i++ {
		team, e := r.CreateTeam(ctx, user, uuid.New(), "Refund retained team")
		must(e)
		teams = append(teams, team)
	}
	must(r.UpdateTeamMember(ctx, user, teams[0].ID, outsider.String()+"@depth.integration.test", "editor"))
	file, e := r.CreateFile(ctx, outsider, uuid.New(), "Retained after refund", teams[0].ID)
	must(e)
	request := func(o PaymentOrder) PaymentRefund {
		key := uuid.New()
		deny(r.RequestRefund(ctx, outsider, o.ID, key, "不是本人的订单申请"))
		parallel(func() error { return r.RequestRefund(ctx, user, o.ID, key, "测试整单全额退款原因") })
		deny(r.RequestRefund(ctx, user, o.ID, key, "不同的退款申请内容"))
		deny(r.RequestRefund(ctx, user, o.ID, uuid.New(), "重复的有效退款申请"))
		var f PaymentRefund
		must(r.DB.First(&f, "order_id=? AND status='requested'", o.ID).Error)
		decision := uuid.New()
		deny(r.DecideRefund(ctx, outsider, o.ID, f.ID, decision, "approve", "没有管理权限不能退款"))
		parallel(func() error {
			return r.DecideRefund(ctx, admin, o.ID, f.ID, decision, "approve", "核对订单后同意全额退款")
		})
		deny(r.DecideRefund(ctx, admin, o.ID, f.ID, decision, "reject", "核对订单后同意全额退款"))
		return f
	}
	confirm := func(o PaymentOrder, f PaymentRefund) {
		result := payments.RefundResult{OrderID: payments.TradeID(o.ID.String()), RequestID: payments.TradeID(f.ID.String()), TradeNo: *o.TradeNo, AppID: o.AppID, SellerID: o.SellerID, Amount: o.Amount, Success: true}
		invalid := result
		invalid.Success = false
		deny(r.ApplyRefund(ctx, f.ID, invalid))
		invalid = result
		invalid.Amount = 1
		deny(r.ApplyRefund(ctx, f.ID, invalid))
		invalid = result
		invalid.RequestID = payments.TradeID(uuid.NewString())
		deny(r.ApplyRefund(ctx, f.ID, invalid))
		parallel(func() error { return r.ApplyRefund(ctx, f.ID, result) })
		must(r.ApplyPayment(ctx, payments.Result{OrderID: result.OrderID, TradeNo: result.TradeNo, AppID: result.AppID, SellerID: result.SellerID, Amount: result.Amount, Status: "TRADE_SUCCESS"}))
		saved, e := r.Order(ctx, user, o.ID)
		must(e)
		if saved.Status != "refunded" || len(saved.Refunds) != 1 || saved.Refunds[0].Status != "succeeded" {
			t.Fatal("refund not durably recorded")
		}
	}
	// Refunding an upgrade restores only the still-paid personal period.
	companyRefund := request(company)
	confirm(company, companyRefund)
	state, e := r.Billing(ctx, user)
	must(e)
	if state.Subscription.Plan != "personal" || !state.Subscription.ExpiresAt.Equal(personalState.Subscription.ExpiresAt) || state.OwnedTeams != 4 {
		t.Fatal("upgrade refund damaged remaining entitlement")
	}
	_, e = r.CreateTeam(ctx, user, uuid.New(), "Over reduced quota")
	deny(e)
	// Re-purchase company, then refund the older personal grant. The remaining
	// company's year starts at its own grant time, without the refunded extension.
	company2 := purchase("company")
	companyGrant = SubscriptionGrant{}
	must(r.DB.First(&companyGrant, "order_id=?", company2.ID).Error)
	personalRefund := request(personal)
	confirm(personal, personalRefund)
	state, e = r.Billing(ctx, user)
	must(e)
	if state.Subscription.Plan != "company" || !state.Subscription.ExpiresAt.Equal(companyGrant.GrantedAt.AddDate(1, 0, 0)) {
		t.Fatal("old refund retained refunded extension", state.Subscription, companyGrant)
	}
	last := request(company2)
	confirm(company2, last)
	state, e = r.Billing(ctx, user)
	must(e)
	if state.Active || state.TeamLimit != 0 || state.Subscription.Plan != "" || state.OwnedTeams != 4 {
		t.Fatal("all-refunded account retains rights or loses teams")
	}
	_, e = r.File(ctx, outsider, file.ID)
	must(e)
	_, e = r.CreateFile(ctx, outsider, uuid.New(), "Collaboration after all refunds", teams[0].ID)
	must(e)
	var count int64
	must(r.DB.Model(&AuditEvent{}).Where("actor_user_id=? AND action='billing.refund_succeeded'", admin).Count(&count).Error)
	if count != 3 {
		t.Fatal("duplicated refund audit", count)
	}
	// A separate pending application can be rejected and retried without altering rights.
	another := purchase("personal")
	key := uuid.New()
	must(r.RequestRefund(ctx, user, another.ID, key, "第一次重新申请退款"))
	var rejected PaymentRefund
	must(r.DB.First(&rejected, "order_id=?", another.ID).Error)
	decision := uuid.New()
	must(r.DecideRefund(ctx, admin, another.ID, rejected.ID, decision, "reject", "订单核实后本次不通过"))
	must(r.DecideRefund(ctx, admin, another.ID, rejected.ID, decision, "reject", "订单核实后本次不通过"))
	must(r.RequestRefund(ctx, user, another.ID, uuid.New(), "补充说明后重新申请退款"))
	var latest PaymentRefund
	must(r.DB.First(&latest, "order_id=? AND status='requested'", another.ID).Error)
	must(r.DB.Model(&AccountSubscription{}).Where("user_id=?", user).Update("expires_at", time.Now().Add(4*24*time.Hour)).Error)
	deny(r.DecideRefund(ctx, admin, another.ID, latest.ID, uuid.New(), "approve", "权益被外部调整应禁止退款"))
}

func TestReviewRefundPreservesOtherEntitlementsIntegration(t *testing.T) {
	r, ids := operationsDB(t)
	ctx := context.Background()
	r.BillingAdmins = map[uuid.UUID]bool{ids[2]: true}
	must := func(e error) {
		t.Helper()
		if e != nil {
			t.Fatal(e)
		}
	}
	deny := func(e error) {
		t.Helper()
		if e == nil {
			t.Fatal("unsafe legacy/refund operation accepted")
		}
	}
	user := ids[0]
	now := time.Now().UTC()
	expiry := now.AddDate(1, 0, 0)
	must(r.DB.Create(&AccountSubscription{UserID: user, Plan: "company", ExpiresAt: expiry, UpdatedAt: now}).Error)
	trade := uuid.NewString()
	order := PaymentOrder{ID: uuid.New(), UserID: user, ClientRequestID: uuid.New(), Plan: "personal", Amount: 9900, Status: "review", AppID: "test-app", SellerID: "test-seller", TradeNo: &trade, PaidAt: &now, CreatedAt: now, ExpiresAt: now}
	must(r.DB.Create(&order).Error)
	must(r.RequestRefund(ctx, user, order.ID, uuid.New(), "未收到权益的异常付款"))
	var f PaymentRefund
	must(r.DB.First(&f, "order_id=?", order.ID).Error)
	deny(r.ResolveOrder(ctx, ids[2], order.ID, uuid.New(), "record_refund", "有退款申请不能登记外部退款", "reference"))
	must(r.DecideRefund(ctx, ids[2], order.ID, f.ID, uuid.New(), "approve", "该款项没有发放权益，退款"))
	result := payments.RefundResult{OrderID: payments.TradeID(order.ID.String()), RequestID: payments.TradeID(f.ID.String()), TradeNo: trade, AppID: order.AppID, SellerID: order.SellerID, Amount: 9900, Success: true}
	must(r.ApplyRefund(ctx, f.ID, result))
	state, e := r.Billing(ctx, user)
	must(e)
	if state.Subscription.Plan != "company" || state.Subscription.ExpiresAt.Sub(expiry) > time.Microsecond || expiry.Sub(state.Subscription.ExpiresAt) > time.Microsecond {
		t.Fatal("review refund altered another purchase")
	}
	legacy := order
	legacy.ID = uuid.New()
	legacy.ClientRequestID = uuid.New()
	legacy.Status = "paid"
	otherTrade := uuid.NewString()
	legacy.TradeNo = &otherTrade
	must(r.DB.Create(&legacy).Error)
	must(r.RequestRefund(ctx, user, legacy.ID, uuid.New(), "历史订单缺少发放记录"))
	f = PaymentRefund{}
	must(r.DB.First(&f, "order_id=?", legacy.ID).Error)
	deny(r.DecideRefund(ctx, ids[2], legacy.ID, f.ID, uuid.New(), "approve", "不能推测旧订单对应权益"))
}

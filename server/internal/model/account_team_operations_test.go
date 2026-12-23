package model

import (
	"context"
	"example.com/design-workbench/server/internal/payments"
	"example.com/design-workbench/server/internal/sms"
	"fmt"
	"github.com/google/uuid"
	"strings"
	"sync"
	"testing"
	"time"
)

func operationsDB(t *testing.T) (*Workbench, []uuid.UUID) {
	r, ids := depthDB(t)
	t.Cleanup(func() {
		r.DB.Where("actor_user_id IN ?", ids).Delete(&AuditEvent{})
		r.DB.Exec("DELETE FROM order_resolutions WHERE order_id IN (SELECT id FROM payment_orders WHERE user_id IN ?)", ids)
		r.DB.Where("user_id IN ?", ids).Delete(&PaymentOrder{})
		r.DB.Model(&DesignFile{}).Where("owner_id IN ?", ids).Update("team_id", nil)
		r.DB.Where("owner_id IN ? OR created_by IN ?", ids, ids).Delete(&Team{})
	})
	return r, ids
}
func TestPhoneChangeIntegration(t *testing.T) {
	r, ids := operationsDB(t)
	ctx := context.Background()
	user := ids[0]
	must := func(e error) {
		t.Helper()
		if e != nil {
			t.Fatal(e)
		}
	}
	deny := func(e error) {
		t.Helper()
		if e == nil {
			t.Fatal("unsafe phone operation accepted")
		}
	}
	old, next, occupied := "19900000101", "19900000102", "19900000103"
	t.Cleanup(func() { r.DB.Where("phone IN ?", []string{old, next, occupied}).Delete(&SMSChallenge{}) })
	must(r.DB.Model(&User{}).Where("id = ?", user).Update("phone", old).Error)
	must(r.DB.Model(&User{}).Where("id = ?", ids[1]).Update("phone", occupied).Error)
	file, e := r.CreateFile(ctx, user, uuid.New(), "retained phone-change design")
	must(e)
	session, refresh, e := r.NewSession(ctx, user, "test-only", old)
	must(e)
	sender := &previewCapture{messages: map[string]sms.Message{}}
	secret := "phone-change-integration-secret-32-characters"
	signin, e := r.SendSMS(ctx, old, "signin", "phone-change-test", secret, nil, sender)
	must(e)
	must(r.DB.Model(&SMSChallenge{}).Where("id = ?", signin.ID).Update("created_at", time.Now().Add(-2*time.Minute)).Error)
	oldProof, e := r.SendSMS(ctx, old, "change_old", "phone-change-test", secret, &user, sender)
	must(e)
	_, e = r.SendSMS(ctx, occupied, "change_new", "phone-change-test", secret, &user, sender)
	deny(e)
	newProof, e := r.SendSMS(ctx, next, "change_new", "phone-change-test", secret, &user, sender)
	must(e)
	_, e = r.VerifySMS(ctx, newProof.ID, next, sender.code(newProof), "change_new", secret, &user, true)
	deny(e)
	wrong := "000000"
	if sender.code(newProof) == wrong {
		wrong = "000001"
	}
	deny(r.ChangePhone(ctx, user, next, oldProof.ID, newProof.ID, sender.code(oldProof), wrong, secret))
	var attempts SMSChallenge
	must(r.DB.First(&attempts, "id = ?", newProof.ID).Error)
	if attempts.Attempts != 1 {
		t.Fatal("failed verification counter was rolled back")
	}
	deny(r.ChangePhone(ctx, ids[1], next, oldProof.ID, newProof.ID, sender.code(oldProof), sender.code(newProof), secret))
	var wg sync.WaitGroup
	out := make(chan error, 8)
	for i := 0; i < 8; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			out <- r.ChangePhone(ctx, user, next, oldProof.ID, newProof.ID, sender.code(oldProof), sender.code(newProof), secret)
		}()
	}
	wg.Wait()
	close(out)
	success := 0
	for e := range out {
		if e == nil {
			success++
		}
	}
	if success != 1 {
		t.Fatalf("phone change applied %d times", success)
	}
	current, e := r.User(ctx, user)
	must(e)
	if current.Phone == nil || *current.Phone != next || current.Email == "" {
		t.Fatal("account identity changed")
	}
	saved, e := r.File(ctx, user, file.ID)
	must(e)
	if saved.OwnerID != user || saved.CurrentVersion != file.CurrentVersion {
		t.Fatal("design ownership/version changed")
	}
	deny(r.CheckSession(ctx, user.String(), session.ID.String()))
	_, _, _, e = r.RefreshSession(ctx, refresh, secret)
	deny(e)
	_, _, e = r.NewSession(ctx, user, "test-only", old)
	deny(e)
	_, e = r.VerifySMS(ctx, signin.ID, old, sender.code(signin), "signin", secret, nil, true)
	deny(e)
	must(r.DB.Model(&SMSChallenge{}).Where("phone = ?", next).Update("created_at", time.Now().Add(-2*time.Minute)).Error)
	login, e := r.SendSMS(ctx, next, "signin", "phone-change-test", secret, nil, sender)
	must(e)
	signed, e := r.VerifySMS(ctx, login.ID, next, sender.code(login), "signin", secret, nil, false)
	must(e)
	if signed.ID != user {
		t.Fatal("new number created a second account")
	}
	_, _, e = r.NewSession(ctx, user, signed.PasswordHash, next)
	must(e)
	var auditCount int64
	must(r.DB.Model(&AuditEvent{}).Where("actor_user_id = ? AND action = 'account.phone_changed'", user).Count(&auditCount).Error)
	if auditCount != 1 {
		t.Fatal("missing or duplicated phone audit")
	}
}

func TestTeamTransferIntegration(t *testing.T) {
	r, ids := operationsDB(t)
	ctx := context.Background()
	owner, target, outsider := ids[0], ids[1], ids[2]
	must := func(e error) {
		t.Helper()
		if e != nil {
			t.Fatal(e)
		}
	}
	deny := func(e error) {
		t.Helper()
		if e == nil {
			t.Fatal("unsafe transfer accepted")
		}
	}
	must(r.DB.Create(&AccountSubscription{UserID: owner, Plan: "personal", ExpiresAt: time.Now().Add(time.Hour)}).Error)
	common := uuid.New()
	team, e := r.CreateTeam(ctx, owner, common, "Transfer team")
	must(e)
	must(r.UpdateTeamMember(ctx, owner, team.ID, target.String(), "viewer"))
	_, e = r.CreateTeamTransfer(ctx, owner, team.ID, outsider, uuid.New())
	deny(e)
	_, e = r.CreateTeamTransfer(ctx, target, team.ID, owner, uuid.New())
	deny(e)
	request := uuid.New()
	transfer, e := r.CreateTeamTransfer(ctx, owner, team.ID, target, request)
	must(e)
	again, e := r.CreateTeamTransfer(ctx, owner, team.ID, target, request)
	must(e)
	if again.ID != transfer.ID {
		t.Fatal("transfer idempotency failed")
	}
	_, e = r.CreateTeamTransfer(ctx, owner, team.ID, target, uuid.New())
	deny(e)
	_, e = r.DecideTeamTransfer(ctx, owner, transfer.ID, "accept")
	deny(e)
	_, e = r.DecideTeamTransfer(ctx, target, transfer.ID, "cancel")
	deny(e)
	_, e = r.DecideTeamTransfer(ctx, target, transfer.ID, "accept")
	deny(e)
	must(r.DB.Create(&AccountSubscription{UserID: target, Plan: "personal", ExpiresAt: time.Now().Add(time.Hour)}).Error)
	targetTeam, e := r.CreateTeam(ctx, target, common, "Target's existing team with same request ID")
	must(e)
	extra, e := r.CreateTeam(ctx, target, uuid.New(), "Extra 2")
	must(e)
	_, e = r.CreateTeam(ctx, target, uuid.New(), "Extra 3")
	must(e)
	_, e = r.DecideTeamTransfer(ctx, target, transfer.ID, "accept")
	deny(e)
	must(r.DeleteTeam(ctx, target, extra.ID))
	fileKey := uuid.New()
	file, e := r.CreateFile(ctx, owner, fileKey, "Transfer canvas", team.ID)
	must(e)
	_, e = r.CreateFile(ctx, target, fileKey, "Other creator same request ID", targetTeam.ID)
	must(e)
	trash, e := r.CreateFile(ctx, owner, uuid.New(), "Transfer trash", team.ID)
	must(e)
	must(r.Delete(ctx, owner, trash.ID))
	share := FileShare{ID: uuid.New(), FileID: file.ID, CreatedBy: owner, TokenHash: make([]byte, 32), CreatedAt: time.Now(), ExpiresAt: time.Now().Add(time.Hour)}
	must(r.DB.Create(&share).Error)
	// Compare persisted JSONB with persisted JSONB (PostgreSQL normalizes key order/spacing).
	file, e = r.File(ctx, owner, file.ID)
	must(e)
	var wg sync.WaitGroup
	errs := make(chan error, 10)
	for i := 0; i < 10; i++ {
		wg.Add(1)
		go func() { defer wg.Done(); _, e := r.DecideTeamTransfer(ctx, target, transfer.ID, "accept"); errs <- e }()
	}
	wg.Wait()
	close(errs)
	for e := range errs {
		must(e)
	}
	accepted, e := r.TeamTransfer(ctx, target, transfer.ID)
	must(e)
	if accepted.Status != "accepted" {
		t.Fatal("transfer not accepted")
	}
	asNew, e := r.File(ctx, target, file.ID)
	must(e)
	asOld, e := r.File(ctx, owner, file.ID)
	must(e)
	if asNew.Role != "owner" || asOld.Role != "editor" || asNew.OwnerID != target || asNew.CurrentVersion != file.CurrentVersion || string(asNew.Scene) != string(file.Scene) {
		t.Fatal("file transfer broke access or design")
	}
	var trashed DesignFile
	must(r.DB.First(&trashed, "id = ?", trash.ID).Error)
	if trashed.OwnerID != target || trashed.DeletedAt == nil {
		t.Fatal("trash not transferred")
	}
	must(r.DB.First(&share, "id = ?", share.ID).Error)
	if share.RevokedAt == nil {
		t.Fatal("old public share not revoked")
	}
	retry, e := r.CreateFile(ctx, owner, fileKey, "Transfer canvas", team.ID)
	must(e)
	if retry.ID != file.ID || retry.Role != "editor" {
		t.Fatal("creation receipt changed with owner")
	}
	retriedTeam, e := r.CreateTeam(ctx, owner, common, "Transfer team")
	must(e)
	if retriedTeam.ID != team.ID || retriedTeam.Role != "editor" {
		t.Fatal("team creation receipt was lost")
	}
	_, e = r.RenameTeam(ctx, owner, team.ID, "not allowed")
	deny(e)
	state, e := r.Billing(ctx, target)
	must(e)
	if state.OwnedTeams != 3 {
		t.Fatal("receiver quota incorrect")
	}
	source, e := r.Billing(ctx, owner)
	must(e)
	if source.OwnedTeams != 0 {
		t.Fatal("source quota not released")
	}
	var audits int64
	must(r.DB.Model(&AuditEvent{}).Where("action = 'team.transfer_accepted' AND request_id = ?", transfer.ID.String()).Count(&audits).Error)
	if audits != 1 {
		t.Fatal("duplicate transfer audit")
	}
	// A removed recipient, expired request and recipient rejection cannot silently transfer ownership.
	next, e := r.CreateTeamTransfer(ctx, target, team.ID, owner, uuid.New())
	must(e)
	must(r.RemoveTeamMember(ctx, target, team.ID, owner))
	_, e = r.DecideTeamTransfer(ctx, owner, next.ID, "accept")
	deny(e)
	_, e = r.DecideTeamTransfer(ctx, target, next.ID, "cancel")
	must(e)
	must(r.UpdateTeamMember(ctx, target, team.ID, owner.String(), "editor"))
	expired, e := r.CreateTeamTransfer(ctx, target, team.ID, owner, uuid.New())
	must(e)
	must(r.DB.Model(&TeamTransfer{}).Where("id = ?", expired.ID).Update("expires_at", time.Now().Add(-time.Second)).Error)
	_, e = r.DecideTeamTransfer(ctx, owner, expired.ID, "accept")
	deny(e)
	last, e := r.CreateTeamTransfer(ctx, target, team.ID, owner, uuid.New())
	must(e)
	rejected, e := r.DecideTeamTransfer(ctx, owner, last.ID, "reject")
	must(e)
	if rejected.Status != "rejected" {
		t.Fatal("recipient rejection not saved")
	}
	// Counterpart suspension cannot trap a pending request until it expires.
	cancelled, e := r.CreateTeamTransfer(ctx, target, team.ID, owner, uuid.New())
	must(e)
	must(r.DB.Model(&User{}).Where("id = ?", owner).Update("disabled_at", time.Now().UTC()).Error)
	_, e = r.DecideTeamTransfer(ctx, owner, cancelled.ID, "accept")
	deny(e)
	cancelled, e = r.DecideTeamTransfer(ctx, target, cancelled.ID, "cancel")
	must(e)
	if cancelled.Status != "cancelled" {
		t.Fatal("disabled recipient prevented cancellation")
	}
	must(r.DB.Model(&User{}).Where("id = ?", owner).Update("disabled_at", nil).Error)
	rejected, e = r.CreateTeamTransfer(ctx, target, team.ID, owner, uuid.New())
	must(e)
	must(r.DB.Model(&User{}).Where("id = ?", target).Update("disabled_at", time.Now().UTC()).Error)
	_, e = r.DecideTeamTransfer(ctx, owner, rejected.ID, "accept")
	deny(e)
	rejected, e = r.DecideTeamTransfer(ctx, owner, rejected.ID, "reject")
	must(e)
	if rejected.Status != "rejected" {
		t.Fatal("disabled sender prevented rejection")
	}
}

func TestBillingOperationsIntegration(t *testing.T) {
	r, ids := operationsDB(t)
	ctx := context.Background()
	admin := ids[2]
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
			t.Fatal("unsafe billing operation accepted")
		}
	}
	makeReview := func(user uuid.UUID) (PaymentOrder, payments.Result) {
		old, e := r.CreateOrder(ctx, user, uuid.New(), "personal", "test-app", "test-seller")
		must(e)
		must(r.DB.Model(&PaymentOrder{}).Where("id = ?", old.ID).Update("expires_at", time.Now().Add(-2*time.Minute)).Error)
		must(r.CloseMissingOrder(ctx, user, old.ID))
		company, e := r.CreateOrder(ctx, user, uuid.New(), "company", "test-app", "test-seller")
		must(e)
		result := payments.Result{OrderID: payments.TradeID(company.ID.String()), AppID: company.AppID, SellerID: company.SellerID, TradeNo: uuid.NewString(), Amount: company.Amount, Status: "TRADE_SUCCESS"}
		must(r.ApplyPayment(ctx, result))
		result.OrderID = payments.TradeID(old.ID.String())
		result.Amount = old.Amount
		result.TradeNo = uuid.NewString()
		must(r.ApplyPayment(ctx, result))
		return old, result
	}
	refund, callback := makeReview(ids[0])
	grant, grantCallback := makeReview(ids[1])
	_, _, e := r.AdminOrders(ctx, ids[0], 1, 20, "review", "")
	deny(e)
	deny(r.ResolveOrder(ctx, ids[0], refund.ID, uuid.New(), "record_refund", "已核实全额退款", "test-refund"))
	views, total, e := r.AdminOrders(ctx, admin, 1, 20, "review", "")
	must(e)
	if total != 2 || len(views) != 2 {
		t.Fatal("review filtering incorrect")
	}
	deny(r.ResolveOrder(ctx, admin, refund.ID, uuid.New(), "grant", "核实后尝试补发权益", ""))
	deny(r.ResolveOrder(ctx, admin, refund.ID, uuid.New(), "record_refund", "已核实全额退款", ""))
	before, e := r.Billing(ctx, ids[0])
	must(e)
	key := uuid.New()
	var wg sync.WaitGroup
	errs := make(chan error, 10)
	for i := 0; i < 10; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			errs <- r.ResolveOrder(ctx, admin, refund.ID, key, "record_refund", "已核实全额退款，登记测试凭证", "qa-refund-reference")
		}()
	}
	wg.Wait()
	close(errs)
	for e := range errs {
		must(e)
	}
	must(r.ApplyPayment(ctx, callback))
	after, e := r.Billing(ctx, ids[0])
	must(e)
	if !after.Subscription.ExpiresAt.Equal(before.Subscription.ExpiresAt) || after.Subscription.Plan != before.Subscription.Plan {
		t.Fatal("refund recording changed unrelated entitlement")
	}
	deny(r.ResolveOrder(ctx, admin, refund.ID, key, "record_refund", "重复提交时修改处理说明", "qa-refund-reference"))
	deny(r.ResolveOrder(ctx, admin, refund.ID, uuid.New(), "grant", "已经退款后不能再补发", ""))
	must(r.DB.Model(&AccountSubscription{}).Where("user_id = ?", ids[1]).Update("expires_at", time.Now().Add(-time.Hour)).Error)
	key2 := uuid.New()
	errs = make(chan error, 10)
	for i := 0; i < 10; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			errs <- r.ResolveOrder(ctx, admin, grant.ID, key2, "grant", "原公司套餐已到期，补发个人套餐一年", "")
		}()
	}
	wg.Wait()
	close(errs)
	for e := range errs {
		must(e)
	}
	state, e := r.Billing(ctx, ids[1])
	must(e)
	if state.Subscription.Plan != "personal" || time.Until(state.Subscription.ExpiresAt) > 367*24*time.Hour || time.Until(state.Subscription.ExpiresAt) < 364*24*time.Hour {
		t.Fatal("manual entitlement was duplicated or incorrect")
	}
	must(r.ApplyPayment(ctx, grantCallback))
	replayed, e := r.Billing(ctx, ids[1])
	must(e)
	if !replayed.Subscription.ExpiresAt.Equal(state.Subscription.ExpiresAt) {
		t.Fatal("provider callback duplicated manual grant")
	}
	item, e := r.AdminOrder(ctx, admin, grant.ID)
	must(e)
	if item.Order.Status != "resolved" || item.Order.Resolution.Action != "grant" || item.Order.Resolution.GrantedExpiresAt == nil {
		t.Fatal("resolution details missing")
	}
	buyer, e := r.Order(ctx, ids[1], grant.ID)
	must(e)
	if buyer.Resolution.Note == "" {
		t.Fatal("buyer cannot read resolution")
	}
	// Order IDs and user IDs occupy separate namespaces; detail lookup must use only order ID.
	lookup := PaymentOrder{ID: ids[0], UserID: ids[1], ClientRequestID: uuid.New(), Plan: "personal", Amount: 9900, Status: "pending", AppID: "test-app", SellerID: "test-seller", CreatedAt: time.Now().Add(-time.Hour), ExpiresAt: time.Now().Add(time.Hour)}
	must(r.DB.Create(&lookup).Error)
	detail, e := r.AdminOrder(ctx, admin, lookup.ID)
	must(e)
	if detail.Order.ID != lookup.ID || detail.User.ID != ids[1] {
		t.Fatal("order detail matched a user ID instead")
	}
	_, e = r.AdminOrder(ctx, ids[0], lookup.ID)
	deny(e)
	_, _, e = r.AdminOrders(ctx, admin, 1, 20, "unknown", "")
	deny(e)
	_, _, e = r.AdminOrders(ctx, admin, 1, 20, "", strings.Repeat("x", 255))
	deny(e)
	var count int64
	must(r.DB.Model(&OrderResolution{}).Where("actor_id = ?", admin).Count(&count).Error)
	if count != 2 {
		t.Fatalf("resolutions: %d", count)
	}
	must(r.DB.Model(&AuditEvent{}).Where("actor_user_id = ? AND action = ?", admin, "billing.review_resolved").Count(&count).Error)
	if count != 2 {
		t.Fatal(fmt.Sprint("billing audit rows ", count))
	}
}

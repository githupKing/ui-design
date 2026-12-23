package model

import (
	"context"
	"sync"
	"testing"
	"time"

	"example.com/design-workbench/server/internal/payments"
	"github.com/google/uuid"
)

func TestTestPlanDeniedWithoutConfigurationOrAdmin(t *testing.T) {
	r := &Workbench{}
	id := uuid.New()
	if r.ActivateTestPlan(context.Background(), id, uuid.New(), "personal", true) == nil {
		t.Fatal("ordinary account accepted")
	}
	r.BillingAdmins = map[uuid.UUID]bool{id: true}
	if r.ActivateTestPlan(context.Background(), id, uuid.New(), "personal", false) == nil {
		t.Fatal("disabled feature accepted")
	}
}

func TestTestSubscriptionIntegration(t *testing.T) {
	r, ids := operationsDB(t)
	ctx := context.Background()
	user, other := ids[0], ids[1]
	r.BillingAdmins = map[uuid.UUID]bool{user: true, other: true}
	must := func(e error) {
		t.Helper()
		if e != nil {
			t.Fatal(e)
		}
	}
	deny := func(e error) {
		t.Helper()
		if e == nil {
			t.Fatal("unsafe test grant accepted")
		}
	}
	deny(r.ActivateTestPlan(ctx, ids[2], uuid.New(), "personal", true))
	deny(r.ActivateTestPlan(ctx, user, uuid.New(), "personal", false))
	deny(r.ActivateTestPlan(ctx, user, uuid.Nil, "personal", true))
	deny(r.ActivateTestPlan(ctx, user, uuid.New(), "invalid", true))
	key := uuid.New()
	var wg sync.WaitGroup
	errs := make(chan error, 8)
	for i := 0; i < 8; i++ {
		wg.Add(1)
		go func() { defer wg.Done(); errs <- r.ActivateTestPlan(ctx, user, key, "personal", true) }()
	}
	wg.Wait()
	close(errs)
	for e := range errs {
		must(e)
	}
	b, e := r.Billing(ctx, user)
	must(e)
	if !b.Active || !b.TestSubscription || b.TeamLimit != 3 || len(b.Orders) != 0 || time.Until(b.Subscription.ExpiresAt) > 31*24*time.Hour {
		t.Fatal("wrong test entitlement", b)
	}
	expiry := b.Subscription.ExpiresAt
	must(r.ActivateTestPlan(ctx, user, uuid.New(), "personal", true))
	again, e := r.Billing(ctx, user)
	must(e)
	if !again.Subscription.ExpiresAt.Equal(expiry) {
		t.Fatal("retry extended the trial")
	}
	deny(r.ActivateTestPlan(ctx, user, key, "company", true))
	var auditCount int64
	must(r.DB.Model(&AuditEvent{}).Where("actor_user_id=? AND action='subscription.test_activated'", user).Count(&auditCount).Error)
	if auditCount != 1 {
		t.Fatal("duplicate audit", auditCount)
	}
	for i := 0; i < 3; i++ {
		_, e = r.CreateTeam(ctx, user, uuid.New(), "Trial team")
		must(e)
	}
	_, e = r.CreateTeam(ctx, user, uuid.New(), "Over quota")
	deny(e)
	// A later paid grant must use the trial as its explicit baseline.
	o, e := r.CreateOrder(ctx, user, uuid.New(), "company", "trial-app", "trial-seller")
	must(e)
	must(r.ApplyPayment(ctx, payments.Result{OrderID: payments.TradeID(o.ID.String()), AppID: o.AppID, SellerID: o.SellerID, TradeNo: uuid.NewString(), Amount: o.Amount, Status: "TRADE_SUCCESS"}))
	paid, e := r.Billing(ctx, user)
	must(e)
	if paid.TestSubscription || paid.Subscription.Plan != "company" {
		t.Fatal("paid plan still labelled trial")
	}
	must(r.ActivateTestPlan(ctx, user, key, "personal", true))
	after, e := r.Billing(ctx, user)
	must(e)
	if after.Subscription.Plan != paid.Subscription.Plan || !after.Subscription.ExpiresAt.Equal(paid.Subscription.ExpiresAt) {
		t.Fatal("retry overwrote paid plan")
	}
	var base SubscriptionBaseline
	must(r.DB.First(&base, "user_id=?", user).Error)
	if base.Plan != "personal" || base.ExpiresAt == nil || !base.ExpiresAt.Equal(expiry) {
		t.Fatal("trial baseline lost")
	}
	var grant SubscriptionGrant
	must(r.DB.First(&grant, "order_id=?", o.ID).Error)
	now := time.Now()
	grant.RevokedAt = &now
	projected := projectSubscription(base, []SubscriptionGrant{grant})
	if projected.Plan != "personal" || !projected.ExpiresAt.Equal(expiry) {
		t.Fatal("refund would discard test baseline")
	}
	// Existing paid or manual subscriptions cannot be overwritten.
	must(r.DB.Create(&AccountSubscription{UserID: other, Plan: "company", ExpiresAt: time.Now().AddDate(1, 0, 0)}).Error)
	deny(r.ActivateTestPlan(ctx, other, uuid.New(), "personal", true))
}

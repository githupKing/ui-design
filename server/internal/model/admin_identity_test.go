package model

import (
	"context"
	"example.com/design-workbench/server/internal/domain"
	"example.com/design-workbench/server/internal/payments"
	"github.com/google/uuid"
	"strings"
	"testing"
)

func TestExternalBillingIdentityIntegration(t *testing.T) {
	r, ids := operationsDB(t)
	ctx := context.Background()
	identity := domain.NewBillingIdentity(domain.AdminAccess{User: domain.AdminAccessUser{ID: "admin-" + uuid.NewString(), ApplicationID: domain.AdminApplicationID, Name: strings.Repeat("管理", 50), Portal: "platform"}, PermissionCodes: []string{"orders:read", "refunds:review"}, AccessVersion: 1})
	must := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	// Remove only this isolated test's actor and associated audit rows.
	t.Cleanup(func() {
		r.DB.Where("actor_user_id = ?", identity.ID).Delete(&AuditEvent{})
		r.DB.Exec("DELETE FROM payment_refunds WHERE actor_id = ?", identity.ID)
		r.DB.Where("id = ?", identity.ID).Delete(&User{})
	})
	must(r.RecordBillingIdentity(ctx, identity))
	must(r.RecordBillingIdentity(ctx, identity))
	var saved User
	must(r.DB.First(&saved, "id = ?", identity.ID).Error)
	if saved.DisabledAt == nil || len([]rune(saved.DisplayName)) != 80 {
		t.Fatal("external actor must remain disabled and have bounded name")
	}
	if _, err := r.User(ctx, identity.ID); err == nil {
		t.Fatal("external actor can access customer workspace")
	}
	if _, _, err := r.NewSession(ctx, identity.ID, saved.PasswordHash); err == nil {
		t.Fatal("external actor can open customer session")
	}
	if _, _, err := r.AdminOrders(ctx, identity.ID, 1, 20, "", ""); err == nil {
		t.Fatal("actor row without RBAC context grants access")
	}
	verified := domain.WithBillingIdentity(ctx, identity)
	if _, _, err := r.AdminOrders(verified, identity.ID, 1, 20, "", ids[0].String()); err != nil {
		t.Fatal(err)
	}
	if _, _, err := r.AdminOrders(verified, ids[0], 1, 20, "", ""); err == nil {
		t.Fatal("actor context can be reused with a customer identity")
	}
	operator, err := r.billingOperator(r.DB.WithContext(verified), identity.ID)
	must(err)
	if operator.DisplayName != saved.DisplayName {
		t.Fatal("audit names disagree")
	}
	order, err := r.CreateOrder(ctx, ids[0], uuid.New(), "personal", "test-app", "test-seller")
	must(err)
	must(r.ApplyPayment(ctx, payments.Result{OrderID: payments.TradeID(order.ID.String()), AppID: order.AppID, SellerID: order.SellerID, TradeNo: "test-" + uuid.NewString(), Amount: order.Amount, Status: "TRADE_SUCCESS"}))
	must(r.RequestRefund(ctx, ids[0], order.ID, uuid.New(), "隔离测试退款原因"))
	var refund PaymentRefund
	must(r.DB.Where("order_id = ?", order.ID).First(&refund).Error)
	key := uuid.New()
	must(r.DecideRefund(verified, identity.ID, order.ID, refund.ID, key, "reject", "隔离测试审核记录"))
	must(r.DecideRefund(verified, identity.ID, order.ID, refund.ID, key, "reject", "隔离测试审核记录"))
	must(r.DB.First(&refund, "id = ?", refund.ID).Error)
	if refund.ActorID == nil || *refund.ActorID != identity.ID || refund.ActorName != saved.DisplayName || refund.Status != "rejected" {
		t.Fatal("external admin refund audit identity lost")
	}
	var auditCount int64
	must(r.DB.Model(&AuditEvent{}).Where("actor_user_id = ? AND action = ?", identity.ID, "billing.refund_rejected").Count(&auditCount).Error)
	if auditCount != 1 {
		t.Fatal("idempotent decision duplicated audit events")
	}
	must(r.DB.Model(&User{}).Where("id = ?", identity.ID).Update("disabled_at", nil).Error)
	if err := r.RecordBillingIdentity(ctx, identity); err == nil {
		t.Fatal("active customer collision accepted")
	}
}

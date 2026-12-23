package model

import (
	"context"
	"encoding/json"
	"errors"
	"example.com/design-workbench/server/internal/domain"
	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"
)

type OrderResolution struct {
	OrderID                                                             uuid.UUID `gorm:"type:uuid;primaryKey"`
	ActorID, ClientRequestID                                            uuid.UUID
	ActorName, Action, Note, RefundReference, PreviousPlan, GrantedPlan string
	PreviousExpiresAt, GrantedExpiresAt                                 *time.Time
	ResolvedAt                                                          time.Time
}
type AdminOrderView struct {
	Order        PaymentOrder
	User         User
	Subscription AccountSubscription
	Jobs         []BillingJob
	Runs         []BillingJobRun
}

func (r *Workbench) CanManageBilling(user uuid.UUID) bool { return r.BillingAdmins[user] }
func (r *Workbench) billingOperator(db *gorm.DB, user uuid.UUID) (User, error) {
	if operator, ok := externalBillingOperator(db, user.String()); ok {
		return operator, nil
	}
	u, e := activeUser(db, user)
	if e != nil {
		return u, e
	}
	if !r.CanManageBilling(user) {
		return u, &domain.Error{Status: 403, Code: "ADMIN_REQUIRED", Message: "当前账号没有订单管理权限"}
	}
	return u, nil
}
func (r *Workbench) AdminOrders(ctx context.Context, actor uuid.UUID, page, size int, status, query string) ([]AdminOrderView, int64, error) {
	db := r.DB.WithContext(ctx)
	if _, e := r.billingOperator(db, actor); e != nil {
		return nil, 0, e
	}
	if page < 1 || page > 1000 || size < 1 || size > 100 || len(query) > 254 {
		return nil, 0, domain.Invalid("查询范围无效")
	}
	q := db.Model(&PaymentOrder{})
	if status != "" {
		switch status {
		case "review", "resolved", "pending", "paid", "closed", "refunded":
			q = q.Where("status = ?", status)
		case "refund_requested":
			q = q.Where("EXISTS (SELECT 1 FROM payment_refunds f WHERE f.order_id=payment_orders.id AND f.status='requested')")
		case "refund_processing":
			q = q.Where("EXISTS (SELECT 1 FROM payment_refunds f WHERE f.order_id=payment_orders.id AND f.status IN ('approved','processing','needs_review'))")
		case "reconciliation_paused":
			q = q.Where("EXISTS (SELECT 1 FROM billing_jobs j WHERE j.order_id=payment_orders.id AND j.status='paused')")
		default:
			return nil, 0, domain.Invalid("订单状态无效")
		}
	}
	if query = strings.TrimSpace(query); query != "" {
		q = q.Where("id::text = ? OR user_id::text = ? OR EXISTS (SELECT 1 FROM app_users u WHERE u.id=payment_orders.user_id AND (u.email = ? OR u.phone = ?))", query, query, strings.ToLower(query), strings.TrimPrefix(query, "+86"))
	}
	var total int64
	if e := q.Count(&total).Error; e != nil {
		return nil, 0, e
	}
	orders := []PaymentOrder{}
	if e := preloadOrder(q).Order("created_at DESC,id").Limit(size).Offset((page - 1) * size).Find(&orders).Error; e != nil {
		return nil, 0, e
	}
	out := make([]AdminOrderView, 0, len(orders))
	ids := []uuid.UUID{}
	for _, o := range orders {
		ids = append(ids, o.UserID)
	}
	if len(ids) == 0 {
		return out, total, nil
	}
	users := []User{}
	subs := []AccountSubscription{}
	if e := db.Where("id IN ?", ids).Find(&users).Error; e != nil {
		return nil, 0, e
	}
	if e := db.Where("user_id IN ?", ids).Find(&subs).Error; e != nil {
		return nil, 0, e
	}
	um := map[uuid.UUID]User{}
	sm := map[uuid.UUID]AccountSubscription{}
	for _, u := range users {
		um[u.ID] = u
	}
	for _, s := range subs {
		sm[s.UserID] = s
	}
	for _, o := range orders {
		out = append(out, AdminOrderView{Order: o, User: um[o.UserID], Subscription: sm[o.UserID]})
	}
	return out, total, nil
}
func (r *Workbench) AdminOrder(ctx context.Context, actor, id uuid.UUID) (AdminOrderView, error) {
	var out AdminOrderView
	db := r.DB.WithContext(ctx)
	if _, e := r.billingOperator(db, actor); e != nil {
		return out, e
	}
	if e := preloadOrder(db).First(&out.Order, "id = ?", id).Error; e != nil {
		if errors.Is(e, gorm.ErrRecordNotFound) {
			return out, domain.NotFound()
		}
		return out, e
	}
	if e := db.First(&out.User, "id = ?", out.Order.UserID).Error; e != nil {
		return out, e
	}
	if e := db.First(&out.Subscription, "user_id = ?", out.Order.UserID).Error; e != nil && !errors.Is(e, gorm.ErrRecordNotFound) {
		return out, e
	}
	jobs, runs, e := r.BillingJobHistory(ctx, actor, id)
	if e != nil {
		return out, e
	}
	out.Jobs = jobs
	out.Runs = runs
	return out, nil
}
func (r *Workbench) ResolveOrder(ctx context.Context, actor, id, request uuid.UUID, action, note, reference string) error {
	if action != "grant" && action != "record_refund" {
		return domain.Invalid("请选择补发原套餐或登记线下退款")
	}
	note = strings.TrimSpace(note)
	reference = strings.TrimSpace(reference)
	if !utf8.ValidString(note) || utf8.RuneCountInString(note) < 5 || utf8.RuneCountInString(note) > 1000 {
		return domain.Invalid("处理说明需为 5–1000 个字符")
	}
	if len(reference) > 128 || strings.IndexFunc(reference, unicode.IsControl) >= 0 || !utf8.ValidString(reference) || (action == "grant" && reference != "") || (action == "record_refund" && reference == "") {
		return domain.Invalid("登记退款必须填写有效的退款凭证号，补发权益无需填写")
	}
	db := r.DB.WithContext(ctx)
	operator, e := r.billingOperator(db, actor)
	if e != nil {
		return e
	}
	var initial PaymentOrder
	if e := db.First(&initial, "id = ?", id).Error; e != nil {
		if errors.Is(e, gorm.ErrRecordNotFound) {
			return domain.NotFound()
		}
		return e
	}
	e = db.Transaction(func(tx *gorm.DB) error {
		if _, e := r.billingOperator(tx, actor); e != nil {
			return e
		}
		// Serialize with provider callbacks, purchases and concurrent operator submissions.
		var user User
		if e := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&user, "id = ?", initial.UserID).Error; e != nil {
			return e
		}
		var order PaymentOrder
		if e := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&order, "id = ?", id).Error; e != nil {
			return e
		}
		var previous OrderResolution
		e := tx.Where("actor_id = ? AND client_request_id = ?", actor, request).First(&previous).Error
		if e == nil {
			if previous.OrderID != id || previous.Action != action || previous.Note != note || previous.RefundReference != reference {
				return domain.ReusedKey()
			}
			return nil
		}
		if !errors.Is(e, gorm.ErrRecordNotFound) {
			return e
		}
		if order.Status != "review" || order.PaidAt == nil || order.TradeNo == nil || *order.TradeNo == "" {
			return &domain.Error{Status: 409, Code: "ORDER_NOT_REVIEWABLE", Message: "该订单不是待核对的已收款订单，或已被处理"}
		}
		var refunds int64
		if e := tx.Model(&PaymentRefund{}).Where("order_id=? AND status<>'rejected'", id).Count(&refunds).Error; e != nil {
			return e
		}
		if refunds > 0 {
			return domain.Invalid("该订单已有退款申请，请先处理退款，不能重复补发或登记退款")
		}
		plan, ok := FindPlan(order.Plan)
		if !ok || plan.Amount != order.Amount {
			return domain.Invalid("订单套餐或金额不符")
		}
		now := time.Now().UTC()
		res := OrderResolution{OrderID: id, ActorID: actor, ActorName: operator.DisplayName, ClientRequestID: request, Action: action, Note: note, RefundReference: reference, ResolvedAt: now}
		var sub AccountSubscription
		e = tx.First(&sub, "user_id = ?", order.UserID).Error
		if e != nil && !errors.Is(e, gorm.ErrRecordNotFound) {
			return e
		}
		res.PreviousPlan = sub.Plan
		if !sub.ExpiresAt.IsZero() {
			res.PreviousExpiresAt = &sub.ExpiresAt
		}
		if action == "grant" {
			if user.DisabledAt != nil {
				return domain.Invalid("账号已停用，不能发放权益")
			}
			if sub.Plan == "company" && order.Plan == "personal" && sub.ExpiresAt.After(now) {
				return domain.Invalid("当前公司套餐有效，不能用个人订单降级或续期公司套餐；请先处理退款或等待套餐到期")
			}
			next, e := grantSubscription(tx, order, sub, now)
			if e != nil {
				return e
			}
			res.GrantedPlan = order.Plan
			res.GrantedExpiresAt = &next.ExpiresAt
		}
		if e := tx.Create(&res).Error; e != nil {
			return e
		}
		if e := tx.Model(&order).Update("status", "resolved").Error; e != nil {
			return e
		}
		metadata, _ := json.Marshal(map[string]string{"orderId": id.String(), "action": action, "userId": order.UserID.String()})
		return tx.Create(&AuditEvent{ID: uuid.New(), ActorUserID: &actor, Action: "billing.review_resolved", RequestID: request.String(), Metadata: metadata}).Error
	})
	if errors.Is(e, gorm.ErrDuplicatedKey) {
		return domain.ReusedKey()
	}
	return e
}

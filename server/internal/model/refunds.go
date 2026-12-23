package model

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"time"
	"unicode/utf8"

	"example.com/design-workbench/server/internal/domain"
	"example.com/design-workbench/server/internal/payments"
	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type PaymentRefund struct {
	ID, OrderID, UserID, ClientRequestID uuid.UUID
	Amount                               int64
	Status, Reason, DecisionNote         string
	ActorID                              *uuid.UUID
	ActorName                            string
	DecisionRequestID                    *uuid.UUID
	CreatedAt                            time.Time
	DecidedAt, CompletedAt, SubmittedAt  *time.Time
	LastError                            string
}

func preloadOrder(db *gorm.DB) *gorm.DB {
	return db.Preload("Resolution").Preload("Refunds", func(q *gorm.DB) *gorm.DB { return q.Order("created_at DESC,id") })
}

func validBillingNote(value string) bool {
	return utf8.ValidString(value) && utf8.RuneCountInString(value) >= 5 && utf8.RuneCountInString(value) <= 1000
}
func refundableOrder(order PaymentOrder) bool {
	return order.PaidAt != nil && order.TradeNo != nil && *order.TradeNo != "" && (order.Status == "paid" || order.Status == "review" || (order.Status == "resolved" && order.Resolution.Action == "grant"))
}
func (r *Workbench) RequestRefund(ctx context.Context, user, id, key uuid.UUID, reason string) error {
	reason = strings.TrimSpace(reason)
	if !validBillingNote(reason) {
		return domain.Invalid("退款原因需为 5–1000 个字符")
	}
	return r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if e := lockAccount(tx, user); e != nil {
			return e
		}
		var order PaymentOrder
		if e := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Preload("Resolution").Where("id=? AND user_id=?", id, user).First(&order).Error; e != nil {
			if errors.Is(e, gorm.ErrRecordNotFound) {
				return domain.NotFound()
			}
			return e
		}
		var prior PaymentRefund
		e := tx.Where("user_id=? AND client_request_id=?", user, key).First(&prior).Error
		if e == nil {
			if prior.OrderID != id || prior.Reason != reason {
				return domain.ReusedKey()
			}
			return nil
		}
		if !errors.Is(e, gorm.ErrRecordNotFound) {
			return e
		}
		if !refundableOrder(order) {
			return domain.Invalid("仅支持已收款且未退款的订单申请全额退款")
		}
		var active, total int64
		if e = tx.Model(&PaymentRefund{}).Where("order_id=? AND status<>'rejected'", id).Count(&active).Error; e != nil {
			return e
		}
		if active > 0 {
			return domain.Invalid("该订单已有退款申请，请查看处理进度")
		}
		if e = tx.Model(&PaymentRefund{}).Where("order_id=?", id).Count(&total).Error; e != nil {
			return e
		}
		if total >= 10 {
			return domain.Invalid("该订单退款申请次数已达上限，请联系管理员")
		}
		item := PaymentRefund{ID: uuid.New(), OrderID: id, UserID: user, ClientRequestID: key, Amount: order.Amount, Status: "requested", Reason: reason, CreatedAt: time.Now().UTC()}
		if e = tx.Create(&item).Error; e != nil {
			return e
		}
		return refundAudit(tx, &user, "billing.refund_requested", key, item)
	})
}

// Decisions are serialized with payment callbacks and manual order resolution.
// Approval only enqueues a durable task; no provider call runs under the transaction.
func (r *Workbench) DecideRefund(ctx context.Context, actor, orderID, id, key uuid.UUID, decision, note string) error {
	if decision != "approve" && decision != "reject" {
		return domain.Invalid("请选择同意退款或拒绝申请")
	}
	note = strings.TrimSpace(note)
	if !validBillingNote(note) {
		return domain.Invalid("退款处理说明需为 5–1000 个字符")
	}
	db := r.DB.WithContext(ctx)
	operator, e := r.billingOperator(db, actor)
	if e != nil {
		return e
	}
	var initial PaymentOrder
	if e = db.First(&initial, "id=?", orderID).Error; e != nil {
		if errors.Is(e, gorm.ErrRecordNotFound) {
			return domain.NotFound()
		}
		return e
	}
	e = db.Transaction(func(tx *gorm.DB) error {
		if _, e := r.billingOperator(tx, actor); e != nil {
			return e
		}
		var user User
		if e := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&user, "id=?", initial.UserID).Error; e != nil {
			return e
		}
		var order PaymentOrder
		if e := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Preload("Resolution").First(&order, "id=?", orderID).Error; e != nil {
			return e
		}
		var item PaymentRefund
		if e := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&item, "id=? AND order_id=?", id, orderID).Error; e != nil {
			if errors.Is(e, gorm.ErrRecordNotFound) {
				return domain.NotFound()
			}
			return e
		}
		var previous PaymentRefund
		e := tx.Where("actor_id=? AND decision_request_id=?", actor, key).First(&previous).Error
		if e == nil {
			approved := previous.Status != "rejected"
			if previous.ID != id || previous.DecisionNote != note || approved != (decision == "approve") {
				return domain.ReusedKey()
			}
			return nil
		}
		if !errors.Is(e, gorm.ErrRecordNotFound) {
			return e
		}
		if item.Status != "requested" {
			return domain.Invalid("该退款申请已经处理，请刷新后查看")
		}
		if decision == "approve" {
			if !refundableOrder(order) || item.Amount != order.Amount {
				return domain.Invalid("订单当前状态不能发起退款")
			}
			if e := r.validateRefundEntitlement(tx, order); e != nil {
				return e
			}
		}
		now := time.Now().UTC()
		status := "rejected"
		if decision == "approve" {
			status = "approved"
		}
		if e := tx.Model(&item).Updates(map[string]any{"status": status, "actor_id": actor, "actor_name": operator.DisplayName, "decision_request_id": key, "decision_note": note, "decided_at": now}).Error; e != nil {
			return e
		}
		if decision == "approve" {
			if e := enqueueBillingJob(tx, order.ID, &id); e != nil {
				return e
			}
		}
		return refundAudit(tx, &actor, "billing.refund_"+status, key, item)
	})
	if errors.Is(e, gorm.ErrDuplicatedKey) {
		return domain.ReusedKey()
	}
	return e
}
func refundAudit(tx *gorm.DB, actor *uuid.UUID, action string, key uuid.UUID, item PaymentRefund) error {
	metadata, _ := json.Marshal(map[string]any{"orderId": item.OrderID.String(), "refundId": item.ID.String(), "userId": item.UserID.String(), "amount": item.Amount})
	return tx.Create(&AuditEvent{ID: uuid.New(), ActorUserID: actor, Action: action, RequestID: key.String(), Metadata: metadata}).Error
}

// MarkRefundSubmitted commits the stable request before crossing the provider boundary.
// A process restart queries that same request before attempting another submission.
func (r *Workbench) MarkRefundSubmitted(ctx context.Context, job BillingJob) (PaymentRefund, error) {
	var item PaymentRefund
	var initial PaymentOrder
	if e := r.DB.WithContext(ctx).First(&initial, "id=?", job.OrderID).Error; e != nil {
		return item, e
	}
	e := r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var user User
		if e := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&user, "id=?", initial.UserID).Error; e != nil {
			return e
		}
		var order PaymentOrder
		if e := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Preload("Resolution").First(&order, "id=?", job.OrderID).Error; e != nil {
			return e
		}
		var current BillingJob
		if e := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("id=? AND lease_token=? AND status='processing' AND lease_until>now()", job.ID, job.LeaseToken).First(&current).Error; e != nil {
			return e
		}
		if job.RefundID == nil {
			return domain.Invalid("退款任务无效")
		}
		if e := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&item, "id=? AND order_id=?", *job.RefundID, job.OrderID).Error; e != nil {
			return e
		}
		if item.Status != "approved" && item.Status != "processing" && item.Status != "needs_review" {
			return domain.Invalid("退款申请当前不能提交")
		}
		if !refundableOrder(order) || item.Amount != order.Amount {
			return domain.Invalid("订单当前状态不能退款")
		}
		if e := r.validateRefundEntitlement(tx, order); e != nil {
			return e
		}
		now := time.Now().UTC()
		if item.SubmittedAt == nil {
			item.SubmittedAt = &now
		}
		item.Status = "processing"
		item.LastError = ""
		return tx.Model(&item).Updates(map[string]any{"status": item.Status, "submitted_at": item.SubmittedAt, "last_error": ""}).Error
	})
	return item, e
}

// Only an affirmative, verified provider result may revoke a grant. Replays
// validate the same identifiers and amount, then leave both money and rights alone.
func (r *Workbench) ApplyRefund(ctx context.Context, id uuid.UUID, result payments.RefundResult) error {
	var initial PaymentRefund
	if e := r.DB.WithContext(ctx).First(&initial, "id=?", id).Error; e != nil {
		return e
	}
	return r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var user User
		if e := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&user, "id=?", initial.UserID).Error; e != nil {
			return e
		}
		var order PaymentOrder
		if e := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Preload("Resolution").First(&order, "id=?", initial.OrderID).Error; e != nil {
			return e
		}
		var item PaymentRefund
		if e := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&item, "id=?", id).Error; e != nil {
			return e
		}
		if !result.Success || result.RequestID != payments.TradeID(id.String()) || result.OrderID != payments.TradeID(order.ID.String()) || result.AppID != order.AppID || result.SellerID != order.SellerID || order.TradeNo == nil || result.TradeNo != *order.TradeNo || result.Amount != item.Amount || item.Amount != order.Amount {
			return payments.ErrUnverified
		}
		if item.Status == "succeeded" && order.Status == "refunded" {
			return nil
		}
		if item.Status != "approved" && item.Status != "processing" && item.Status != "needs_review" {
			return domain.Invalid("退款尚未审批")
		}
		if !refundableOrder(order) {
			return domain.Invalid("订单状态与退款结果不一致")
		}
		if e := r.validateRefundEntitlement(tx, order); e != nil {
			return e
		}
		now := time.Now().UTC()
		changed := tx.Model(&SubscriptionGrant{}).Where("order_id=? AND revoked_at IS NULL", order.ID).Update("revoked_at", now)
		if changed.Error != nil {
			return changed.Error
		}
		if changed.RowsAffected > 0 {
			remaining, e := ledgerProjection(tx, order.UserID)
			if e != nil {
				return e
			}
			if e = saveSubscription(tx, remaining); e != nil {
				return e
			}
		}
		if e := tx.Model(&item).Updates(map[string]any{"status": "succeeded", "completed_at": now, "last_error": ""}).Error; e != nil {
			return e
		}
		if e := tx.Model(&order).Update("status", "refunded").Error; e != nil {
			return e
		}
		return refundAudit(tx, item.ActorID, "billing.refund_succeeded", id, item)
	})
}

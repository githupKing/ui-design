// Package billingworker reconciles durable payment tasks outside HTTP requests.
package billingworker

import (
	"context"
	"errors"
	"time"

	"example.com/design-workbench/server/internal/model"
	"example.com/design-workbench/server/internal/payments"
	"gorm.io/gorm"
)

type Gateway interface {
	Identity() (string, string)
	Query(context.Context, string) (payments.Result, error)
	Close(context.Context, string, string) error
	Refund(context.Context, string, string, string, int64) (payments.RefundResult, error)
	QueryRefund(context.Context, string, string, string, int64) (payments.RefundResult, error)
}
type Worker struct {
	Store   *model.Workbench
	Gateway Gateway
}
type outcome struct {
	name, code string
	delay      time.Duration
	pause      bool
}

// RunOne returns false when no due task exists. Provider calls never hold DB locks.
// The lease survives process loss; both provider keys and business writes are idempotent.
func (w *Worker) RunOne(ctx context.Context) (bool, error) {
	app, seller := w.Gateway.Identity()
	job, e := w.Store.ClaimBillingJob(ctx, app, seller)
	if errors.Is(e, gorm.ErrRecordNotFound) {
		return false, nil
	}
	if e != nil {
		return false, e
	}
	jobCtx, cancel := context.WithTimeout(ctx, 25*time.Second)
	defer cancel()
	result := w.process(jobCtx, job)
	if ctx.Err() != nil {
		return true, ctx.Err()
	}
	finishCtx, finishCancel := context.WithTimeout(ctx, 5*time.Second)
	defer finishCancel()
	return true, w.Store.FinishBillingJob(finishCtx, job, result.name, result.code, result.delay, result.pause)
}
func retry(job model.BillingJob, err error) outcome {
	delay := 30 * time.Second
	for i := 0; i < job.Failures && delay < 30*time.Minute; i++ {
		delay *= 2
	}
	if delay > time.Hour {
		delay = time.Hour
	}
	return outcome{name: "retry", code: payments.ErrorCode(err), delay: delay, pause: errors.Is(err, payments.ErrUnverified)}
}
func (w *Worker) process(ctx context.Context, job model.BillingJob) outcome {
	var order model.PaymentOrder
	if e := w.Store.DB.WithContext(ctx).First(&order, "id=?", job.OrderID).Error; e != nil {
		return outcome{name: "store_unavailable", code: "STORE_UNAVAILABLE", delay: time.Minute}
	}
	if job.Kind == "refund" {
		return w.refund(ctx, job, order)
	}
	switch order.Status {
	case "paid", "review", "resolved", "refunded":
		return outcome{name: "order_settled"}
	case "pending", "closed":
	default:
		return outcome{name: "invalid_order", code: "ORDER_STATE_INVALID", pause: true}
	}
	result, e := w.Gateway.Query(ctx, order.ID.String())
	if errors.Is(e, payments.ErrNotFound) {
		if time.Now().Before(order.ExpiresAt.Add(time.Minute)) {
			return outcome{name: "awaiting_checkout", delay: time.Minute}
		}
		if e = w.Store.CloseMissingOrder(ctx, order.UserID, order.ID); e != nil {
			return outcome{name: "store_unavailable", code: "STORE_UNAVAILABLE", delay: time.Minute}
		}
		return closed(order, "order_absent")
	}
	if e != nil {
		return retry(job, e)
	}
	// Bind the signed answer to this task before changing any other order or closing a trade.
	if result.OrderID != payments.TradeID(order.ID.String()) || result.AppID != order.AppID || result.SellerID != order.SellerID || result.Amount != order.Amount || result.TradeNo == "" || (order.TradeNo != nil && *order.TradeNo != result.TradeNo) {
		return retry(job, payments.ErrUnverified)
	}
	if result.Status != "TRADE_SUCCESS" && result.Status != "TRADE_FINISHED" && result.Status != "TRADE_CLOSED" && result.Status != "WAIT_BUYER_PAY" {
		return outcome{name: "unknown_status", code: "PROVIDER_STATUS_UNKNOWN", pause: true}
	}
	if e = w.Store.ApplyPayment(ctx, result); e != nil {
		return outcome{name: "apply_failed", code: "PAYMENT_APPLY_FAILED", delay: time.Minute}
	}
	switch result.Status {
	case "TRADE_SUCCESS", "TRADE_FINISHED":
		return outcome{name: "payment_confirmed"}
	case "TRADE_CLOSED":
		return closed(order, "order_closed")
	case "WAIT_BUYER_PAY":
		if time.Now().Before(order.ExpiresAt.Add(time.Minute)) {
			return outcome{name: "awaiting_payment", delay: time.Minute}
		}
		if e = w.Gateway.Close(ctx, order.ID.String(), result.TradeNo); e != nil {
			return retry(job, e)
		}
		result.Status = "TRADE_CLOSED"
		if e = w.Store.ApplyPayment(ctx, result); e != nil {
			return outcome{name: "apply_failed", code: "PAYMENT_APPLY_FAILED", delay: time.Minute}
		}
		return closed(order, "expired_trade_closed")
	default:
		return outcome{name: "unknown_status", code: "PROVIDER_STATUS_UNKNOWN", pause: true}
	}
}
func closed(order model.PaymentOrder, name string) outcome {
	// A late verified payment can still grant entitlement after local closure.
	// Revisit recently closed orders even when the provider notification was lost.
	delay := time.Hour
	if time.Now().After(order.ExpiresAt.Add(7 * 24 * time.Hour)) {
		delay = 0
	}
	return outcome{name: name, delay: delay}
}

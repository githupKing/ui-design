package billingworker

import (
	"context"
	"errors"
	"example.com/design-workbench/server/internal/domain"
	"example.com/design-workbench/server/internal/model"
	"example.com/design-workbench/server/internal/payments"
	"time"
)

func (w *Worker) refund(ctx context.Context, job model.BillingJob, order model.PaymentOrder) outcome {
	if job.RefundID == nil {
		return outcome{name: "invalid_refund", code: "REFUND_TASK_INVALID", pause: true}
	}
	var item model.PaymentRefund
	if e := w.Store.DB.WithContext(ctx).First(&item, "id=? AND order_id=?", *job.RefundID, order.ID).Error; e != nil {
		return outcome{name: "store_unavailable", code: "STORE_UNAVAILABLE", delay: time.Minute}
	}
	if item.Status == "succeeded" {
		return outcome{name: "refund_confirmed"}
	}
	if order.TradeNo == nil || item.Status == "requested" || item.Status == "rejected" {
		return outcome{name: "invalid_refund", code: "REFUND_NOT_APPROVED", pause: true}
	}
	submitted := item.SubmittedAt != nil
	if submitted && time.Since(*item.SubmittedAt) < 10*time.Second {
		return outcome{name: "awaiting_refund", delay: 10*time.Second - time.Since(*item.SubmittedAt)}
	}
	var result payments.RefundResult
	// An uncertain earlier submission must be queried even if local entitlement
	// changed afterwards. A positive result is never followed by another refund call.
	if submitted {
		answer, e := w.Gateway.QueryRefund(ctx, order.ID.String(), *order.TradeNo, item.ID.String(), item.Amount)
		if e == nil {
			if answer.Success {
				return w.applyRefund(ctx, item, answer)
			}
			if time.Since(*item.SubmittedAt) > 24*time.Hour {
				return outcome{name: "refund_needs_review", code: "REFUND_STATUS_PENDING", pause: true}
			}
			return outcome{name: "awaiting_refund", delay: time.Minute}
		}
		if !errors.Is(e, payments.ErrRefundNotFound) {
			return refundRetry(job, e)
		}
	}
	_, e := w.Store.MarkRefundSubmitted(ctx, job)
	if e != nil {
		var problem *domain.Error
		if errors.As(e, &problem) {
			return outcome{name: "refund_needs_review", code: "REFUND_ENTITLEMENT_CONFLICT", pause: true}
		}
		return outcome{name: "store_unavailable", code: "STORE_UNAVAILABLE", delay: time.Minute}
	}
	result, e = w.Gateway.Refund(ctx, order.ID.String(), *order.TradeNo, item.ID.String(), item.Amount)
	if e != nil {
		return refundRetry(job, e)
	}
	if !result.Success {
		return outcome{name: "awaiting_refund", delay: 15 * time.Second}
	}
	return w.applyRefund(ctx, item, result)
}
func (w *Worker) applyRefund(ctx context.Context, item model.PaymentRefund, result payments.RefundResult) outcome {
	if e := w.Store.ApplyRefund(ctx, item.ID, result); e != nil {
		if errors.Is(e, payments.ErrUnverified) {
			return outcome{name: "refund_needs_review", code: "UNVERIFIED_RESPONSE", pause: true}
		}
		var problem *domain.Error
		if errors.As(e, &problem) {
			return outcome{name: "refund_needs_review", code: "REFUND_ENTITLEMENT_CONFLICT", pause: true}
		}
		return outcome{name: "apply_failed", code: "REFUND_APPLY_FAILED", delay: time.Minute}
	}
	return outcome{name: "refund_confirmed"}
}
func refundRetry(job model.BillingJob, e error) outcome {
	result := retry(job, e)
	var provider *payments.ProviderError
	if errors.As(e, &provider) && provider.Code != "ACQ.SYSTEM_ERROR" {
		result.pause = true
	}
	if errors.Is(e, payments.ErrNotFound) {
		result.pause = true
	}
	if result.pause {
		result.name = "refund_needs_review"
	}
	return result
}

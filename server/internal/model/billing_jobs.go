package model

import (
	"context"
	"encoding/json"
	"errors"
	"example.com/design-workbench/server/internal/domain"
	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"time"
)

type BillingJob struct {
	ID, OrderID            uuid.UUID
	RefundID               *uuid.UUID
	Kind, Status           string
	Attempts, Failures     int
	NextRunAt              time.Time
	LeaseToken             *uuid.UUID
	LeaseUntil             *time.Time
	LastOutcome, LastError string
	CreatedAt, UpdatedAt   time.Time
}
type BillingJobRun struct {
	ID, JobID             uuid.UUID
	Attempt               int
	Outcome, ErrorCode    string
	StartedAt, FinishedAt time.Time
}

func enqueueBillingJob(tx *gorm.DB, order uuid.UUID, refund *uuid.UUID) error {
	kind := "order"
	if refund != nil {
		kind = "refund"
	}
	now := time.Now().UTC()
	return tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&BillingJob{ID: uuid.New(), OrderID: order, RefundID: refund, Kind: kind, Status: "queued", NextRunAt: now.Add(30 * time.Second), CreatedAt: now, UpdatedAt: now}).Error
}
func (r *Workbench) ClaimBillingJob(ctx context.Context, app, seller string) (BillingJob, error) {
	var job BillingJob
	err := r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		now := time.Now().UTC()
		e := tx.Clauses(clause.Locking{Strength: "UPDATE", Options: "SKIP LOCKED"}).Where("((status='queued' AND next_run_at<=?) OR (status='processing' AND lease_until<=?)) AND EXISTS (SELECT 1 FROM payment_orders o WHERE o.id=billing_jobs.order_id AND o.app_id=? AND o.seller_id=?)", now, now, app, seller).Order("next_run_at,id").First(&job).Error
		if e != nil {
			return e
		}
		token := uuid.New()
		until := now.Add(2 * time.Minute)
		job.Status = "processing"
		job.Attempts++
		job.LeaseToken = &token
		job.LeaseUntil = &until
		job.UpdatedAt = now
		return tx.Model(&BillingJob{}).Where("id=?", job.ID).Updates(map[string]any{"status": job.Status, "attempts": job.Attempts, "lease_token": token, "lease_until": until, "updated_at": now}).Error
	})
	return job, err
}

// Finish is fenced by the lease token; a stale process cannot overwrite a newer attempt.
func (r *Workbench) FinishBillingJob(ctx context.Context, job BillingJob, outcome, code string, delay time.Duration, pause bool) error {
	return r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var current BillingJob
		e := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("id=? AND status='processing' AND lease_token=?", job.ID, job.LeaseToken).First(&current).Error
		if errors.Is(e, gorm.ErrRecordNotFound) {
			return nil
		}
		if e != nil {
			return e
		}
		now := time.Now().UTC()
		failures := 0
		if code != "" {
			failures = current.Failures + 1
		}
		status := "done"
		if delay > 0 {
			status = "queued"
		}
		if pause || failures >= 12 {
			status = "paused"
		}
		if e = tx.Model(&current).Updates(map[string]any{"status": status, "failures": failures, "last_outcome": outcome, "last_error": code, "lease_token": nil, "lease_until": nil, "next_run_at": now.Add(delay), "updated_at": now}).Error; e != nil {
			return e
		}
		if current.RefundID != nil {
			updates := map[string]any{"last_error": code}
			if status == "paused" {
				updates["status"] = "needs_review"
			}
			if e = tx.Model(&PaymentRefund{}).Where("id=? AND status IN ('approved','processing','needs_review')", *current.RefundID).Updates(updates).Error; e != nil {
				return e
			}
		}
		if e = tx.Create(&BillingJobRun{ID: uuid.New(), JobID: job.ID, Attempt: job.Attempts, Outcome: outcome, ErrorCode: code, StartedAt: job.UpdatedAt, FinishedAt: now}).Error; e != nil {
			return e
		}
		// Keep a bounded diagnostic history per job; permanent business changes use audit_events.
		return tx.Exec("DELETE FROM billing_job_runs WHERE job_id=? AND id NOT IN (SELECT id FROM billing_job_runs WHERE job_id=? ORDER BY attempt DESC LIMIT 100)", job.ID, job.ID).Error
	})
}
func (r *Workbench) ScheduleOrderQuery(ctx context.Context, user, id uuid.UUID) error {
	order, e := r.Order(ctx, user, id)
	if e != nil {
		return e
	}
	if order.Status != "pending" && order.Status != "closed" {
		return nil
	}
	return r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		now := time.Now().UTC()
		q := tx.Model(&PaymentOrder{}).Where("id=? AND (last_query_at IS NULL OR last_query_at<?)", id, now.Add(-8*time.Second)).Update("last_query_at", now)
		if q.Error != nil {
			return q.Error
		}
		if q.RowsAffected == 0 {
			return nil
		}
		if e := enqueueBillingJob(tx, id, nil); e != nil {
			return e
		}
		return tx.Model(&BillingJob{}).Where("order_id=? AND kind='order' AND status IN ('queued','done')", id).Updates(map[string]any{"status": "queued", "failures": 0, "next_run_at": now, "updated_at": now}).Error
	})
}
func (r *Workbench) RetryBillingJob(ctx context.Context, actor, orderID, jobID uuid.UUID) error {
	return r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if _, e := r.billingOperator(tx, actor); e != nil {
			return e
		}
		var job BillingJob
		if e := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("id=? AND order_id=?", jobID, orderID).First(&job).Error; e != nil {
			return domain.NotFound()
		}
		if job.Status == "processing" {
			return domain.Invalid("任务正在处理中，请稍后查看")
		}
		if job.Status == "done" {
			return domain.Invalid("该核对任务已完成")
		}
		now := time.Now().UTC()
		if job.UpdatedAt.After(now.Add(-10 * time.Second)) {
			return domain.Invalid("请等待 10 秒后再核对")
		}
		if e := tx.Model(&job).Updates(map[string]any{"status": "queued", "failures": 0, "next_run_at": now, "updated_at": now}).Error; e != nil {
			return e
		}
		meta, _ := json.Marshal(map[string]string{"orderId": orderID.String(), "jobId": jobID.String()})
		return tx.Create(&AuditEvent{ID: uuid.New(), ActorUserID: &actor, Action: "billing.job_retried", RequestID: uuid.NewString(), Metadata: meta}).Error
	})
}
func (r *Workbench) BillingJobHistory(ctx context.Context, actor, orderID uuid.UUID) ([]BillingJob, []BillingJobRun, error) {
	db := r.DB.WithContext(ctx)
	if _, e := r.billingOperator(db, actor); e != nil {
		return nil, nil, e
	}
	jobs := []BillingJob{}
	runs := []BillingJobRun{}
	if e := db.Where("order_id=?", orderID).Order("created_at DESC,id").Limit(20).Find(&jobs).Error; e != nil {
		return nil, nil, e
	}
	ids := []uuid.UUID{}
	for _, j := range jobs {
		ids = append(ids, j.ID)
	}
	if len(ids) > 0 {
		if e := db.Where("job_id IN ?", ids).Order("finished_at DESC,id").Limit(40).Find(&runs).Error; e != nil {
			return nil, nil, e
		}
	}
	return jobs, runs, nil
}

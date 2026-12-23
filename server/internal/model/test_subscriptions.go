package model

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	"example.com/design-workbench/server/internal/domain"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

type TestSubscription struct {
	UserID               uuid.UUID `gorm:"primaryKey"`
	Plan                 string
	ClientRequestID      uuid.UUID
	CreatedAt, ExpiresAt time.Time
}

// Only explicit operators can activate their own one-time 30-day test plan.
// The caller must also disable this path whenever real payment is enabled.
func (r *Workbench) ActivateTestPlan(ctx context.Context, user, request uuid.UUID, plan string, enabled bool) error {
	if !enabled || !r.CanManageBilling(user) {
		return &domain.Error{Status: 403, Code: "TEST_PLAN_DISABLED", Message: "测试套餐仅向已启用测试开通的管理员开放"}
	}
	if _, ok := FindPlan(plan); !ok || request == uuid.Nil {
		return domain.Invalid("测试套餐参数无效")
	}
	return r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := lockAccount(tx, user); err != nil {
			return err
		}
		var previous TestSubscription
		err := tx.First(&previous, "user_id=?", user).Error
		if err == nil {
			if previous.Plan != plan {
				return domain.ReusedKey()
			}
			// A retry never changes the original expiry or a later paid plan.
			return nil
		}
		if !errors.Is(err, gorm.ErrRecordNotFound) {
			return err
		}
		var paidHistory, baselines int64
		if err = tx.Model(&PaymentOrder{}).Where("user_id=?", user).Count(&paidHistory).Error; err != nil {
			return err
		}
		if err = tx.Model(&SubscriptionBaseline{}).Where("user_id=?", user).Count(&baselines).Error; err != nil {
			return err
		}
		var current AccountSubscription
		err = tx.First(&current, "user_id=?", user).Error
		if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
			return err
		}
		if paidHistory != 0 || baselines != 0 || current.ExpiresAt.After(time.Now()) {
			return domain.Invalid("已有套餐或支付记录，不能用测试套餐覆盖现有权益")
		}
		now := time.Now().UTC().Truncate(time.Microsecond)
		trial := TestSubscription{UserID: user, Plan: plan, ClientRequestID: request, CreatedAt: now, ExpiresAt: now.AddDate(0, 0, 30)}
		if err = tx.Create(&trial).Error; err != nil {
			return err
		}
		// Preserve this explicit non-payment grant if a later real order is refunded.
		baseline := SubscriptionBaseline{UserID: user, Plan: plan, ExpiresAt: &trial.ExpiresAt, CreatedAt: now}
		if err = tx.Create(&baseline).Error; err != nil {
			return err
		}
		if err = saveSubscription(tx, AccountSubscription{UserID: user, Plan: plan, ExpiresAt: trial.ExpiresAt, UpdatedAt: now}); err != nil {
			return err
		}
		metadata, _ := json.Marshal(map[string]any{"plan": plan, "expiresAt": trial.ExpiresAt, "days": 30, "source": "test"})
		return tx.Create(&AuditEvent{ID: uuid.New(), ActorUserID: &user, Action: "subscription.test_activated", RequestID: request.String(), Metadata: metadata}).Error
	})
}

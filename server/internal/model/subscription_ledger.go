package model

import (
	"errors"
	"example.com/design-workbench/server/internal/domain"
	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"time"
)

type SubscriptionBaseline struct {
	UserID    uuid.UUID `gorm:"primaryKey"`
	Plan      string
	ExpiresAt *time.Time
	CreatedAt time.Time
}
type SubscriptionGrant struct {
	OrderID   uuid.UUID `gorm:"primaryKey"`
	UserID    uuid.UUID
	Sequence  int64 `gorm:"autoIncrement"`
	Plan      string
	GrantedAt time.Time
	RevokedAt *time.Time
}

// The caller holds the account lock. A grant and the resulting subscription are
// committed together with the payment or operator resolution.
func grantSubscription(tx *gorm.DB, order PaymentOrder, previous AccountSubscription, now time.Time) (AccountSubscription, error) {
	now = now.UTC().Truncate(time.Microsecond)
	baseline := SubscriptionBaseline{UserID: order.UserID, Plan: previous.Plan, CreatedAt: now}
	if !previous.ExpiresAt.IsZero() {
		expiry := previous.ExpiresAt
		baseline.ExpiresAt = &expiry
	}
	if e := tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&baseline).Error; e != nil {
		return AccountSubscription{}, e
	}
	grant := SubscriptionGrant{OrderID: order.ID, UserID: order.UserID, Plan: order.Plan, GrantedAt: now}
	if e := tx.Create(&grant).Error; e != nil {
		return AccountSubscription{}, e
	}
	base := now
	if previous.ExpiresAt.After(base) {
		base = previous.ExpiresAt
	}
	next := AccountSubscription{UserID: order.UserID, Plan: order.Plan, ExpiresAt: base.AddDate(1, 0, 0), UpdatedAt: now}
	return next, saveSubscription(tx, next)
}
func saveSubscription(tx *gorm.DB, sub AccountSubscription) error {
	if sub.Plan == "" {
		return tx.Where("user_id=?", sub.UserID).Delete(&AccountSubscription{}).Error
	}
	return tx.Clauses(clause.OnConflict{Columns: []clause.Column{{Name: "user_id"}}, DoUpdates: clause.AssignmentColumns([]string{"plan", "expires_at", "updated_at"})}).Create(&sub).Error
}
func projectSubscription(baseline SubscriptionBaseline, grants []SubscriptionGrant) AccountSubscription {
	state := AccountSubscription{UserID: baseline.UserID, Plan: baseline.Plan}
	if baseline.ExpiresAt != nil {
		state.ExpiresAt = *baseline.ExpiresAt
	}
	for _, grant := range grants {
		if grant.RevokedAt != nil {
			continue
		}
		base := grant.GrantedAt
		if state.ExpiresAt.After(base) {
			base = state.ExpiresAt
		}
		state.Plan = grant.Plan
		state.ExpiresAt = base.AddDate(1, 0, 0)
	}
	state.UpdatedAt = time.Now().UTC()
	return state
}
func ledgerProjection(tx *gorm.DB, user uuid.UUID) (AccountSubscription, error) {
	var baseline SubscriptionBaseline
	if e := tx.First(&baseline, "user_id=?", user).Error; e != nil {
		return AccountSubscription{}, e
	}
	grants := []SubscriptionGrant{}
	if e := tx.Where("user_id=?", user).Order("sequence").Find(&grants).Error; e != nil {
		return AccountSubscription{}, e
	}
	return projectSubscription(baseline, grants), nil
}
func (r *Workbench) validateRefundEntitlement(tx *gorm.DB, order PaymentOrder) error {
	var grant SubscriptionGrant
	e := tx.First(&grant, "order_id=?", order.ID).Error
	if errors.Is(e, gorm.ErrRecordNotFound) && order.Status == "review" {
		return nil
	}
	if e != nil {
		if errors.Is(e, gorm.ErrRecordNotFound) {
			return domain.Invalid("此旧订单缺少可追溯的权益流水，需先核对历史权益，不能自动退款")
		}
		return e
	}
	if grant.RevokedAt != nil {
		return domain.Invalid("该订单权益已经撤销")
	}
	expected, e := ledgerProjection(tx, order.UserID)
	if e != nil {
		return e
	}
	var actual AccountSubscription
	e = tx.First(&actual, "user_id=?", order.UserID).Error
	if e != nil && !errors.Is(e, gorm.ErrRecordNotFound) {
		return e
	}
	if expected.Plan != actual.Plan || !expected.ExpiresAt.Equal(actual.ExpiresAt) {
		return domain.Invalid("当前权益与订单流水不一致，请先核对后再退款")
	}
	return nil
}

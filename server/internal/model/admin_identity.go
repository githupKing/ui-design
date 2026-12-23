package model

import (
	"context"
	"errors"
	"example.com/design-workbench/server/internal/domain"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"time"
)

// An unloginable, disabled audit identity preserves existing actor foreign keys.
// It cannot own a customer session or acquire customer/admin rights. Only a fresh
// RBAC-verified request context can use it as a billing operator.
func (r *Workbench) RecordBillingIdentity(ctx context.Context, identity domain.BillingIdentity) error {
	now := time.Now().UTC()
	name := billingActorName(identity.Name)
	email := "rbac-" + identity.ID.String() + "@jiezhou-admin.invalid"
	user := User{ID: identity.ID, Email: email, DisplayName: name, PasswordHash: "!external-rbac-audit-only", DisabledAt: &now}
	db := r.DB.WithContext(ctx)
	if err := db.Clauses(clause.OnConflict{DoNothing: true}).Create(&user).Error; err != nil {
		return err
	}
	var saved User
	if err := db.First(&saved, "id = ?", identity.ID).Error; err != nil {
		return err
	}
	if saved.Email != email || saved.DisabledAt == nil || saved.PasswordHash != "!external-rbac-audit-only" {
		return errors.New("external billing identity collision")
	}
	if saved.DisplayName != user.DisplayName {
		return db.Model(&User{}).Where("id = ? AND disabled_at IS NOT NULL", identity.ID).Update("display_name", user.DisplayName).Error
	}
	return nil
}

func externalBillingOperator(db *gorm.DB, userID string) (User, bool) {
	identity, ok := domain.BillingIdentityFrom(db.Statement.Context)
	if !ok || identity.ID.String() != userID {
		return User{}, false
	}
	return User{ID: identity.ID, DisplayName: billingActorName(identity.Name)}, true
}

func billingActorName(name string) string {
	value := []rune("后台 / " + name)
	if len(value) > 80 {
		value = value[:80]
	}
	return string(value)
}

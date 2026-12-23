package model

import (
	"context"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"example.com/design-workbench/server/internal/domain"
	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"regexp"
	"sort"
	"time"
)

func lockPhoneIdentity(tx *gorm.DB, phone string) error {
	return tx.Exec("SELECT pg_advisory_xact_lock(hashtextextended(?,0))", "sms-identity:"+phone).Error
}

// ChangePhone proves possession of both numbers and preserves the account identity.
// Authentication failures commit attempt counters; successful changes invalidate all old sessions/codes.
func (r *Workbench) ChangePhone(ctx context.Context, user uuid.UUID, phone string, oldID, newID uuid.UUID, oldCode, newCode, secret string) error {
	number, err := NormalizePhone(phone)
	if err != nil {
		return err
	}
	validCode := regexp.MustCompile(`^[0-9]{6}$`)
	if oldID == newID || !validCode.MatchString(oldCode) || !validCode.MatchString(newCode) {
		return smsInvalid()
	}
	initial, err := r.User(ctx, user)
	if err != nil {
		return err
	}
	if initial.Phone == nil || *initial.Phone == number {
		return domain.Invalid("请填写与原号码不同的新手机号")
	}
	oldPhone := *initial.Phone
	var authErr error
	err = r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		phones := []string{oldPhone, number}
		sort.Strings(phones)
		for _, p := range phones {
			if e := lockPhoneIdentity(tx, p); e != nil {
				return e
			}
		}
		if e := lockAccount(tx, user); e != nil {
			return e
		}
		current, e := activeUser(tx, user)
		if e != nil {
			return e
		}
		if current.Phone == nil || *current.Phone != oldPhone {
			return domain.Invalid("绑定状态已变化，请刷新后重试")
		}
		challenges := []struct {
			id                   uuid.UUID
			phone, purpose, code string
		}{{oldID, oldPhone, "change_old", oldCode}, {newID, number, "change_new", newCode}}
		now := time.Now().UTC()
		for _, v := range challenges {
			var c SMSChallenge
			e := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&c, "id = ?", v.id).Error
			if errors.Is(e, gorm.ErrRecordNotFound) {
				authErr = smsInvalid()
				return nil
			}
			if e != nil {
				return e
			}
			if c.UserID == nil || *c.UserID != user || c.Phone != v.phone || c.Purpose != v.purpose || c.ConsumedAt != nil || c.Attempts >= 5 || !c.ExpiresAt.After(now) {
				authErr = smsInvalid()
				return nil
			}
			if subtle.ConstantTimeCompare(c.CodeHash, smsHash(secret, c.ID.String()+":"+v.code)) != 1 {
				authErr = smsInvalid()
				return tx.Model(&c).Update("attempts", c.Attempts+1).Error
			}
		}
		var count int64
		if e := tx.Model(&User{}).Where("phone = ?", number).Count(&count).Error; e != nil {
			return e
		}
		if count > 0 {
			return domain.Invalid("新手机号已绑定其他账号，不能直接合并")
		}
		if e := tx.Model(&User{}).Where("id = ?", user).Update("phone", number).Error; e != nil {
			return e
		}
		// Phone locks also serialize old signin challenges, preventing an old code creating a new identity.
		if e := tx.Model(&SMSChallenge{}).Where("consumed_at IS NULL AND (user_id = ? OR phone IN ?)", user, phones).Update("consumed_at", now).Error; e != nil {
			return e
		}
		if e := tx.Model(&AuthSession{}).Where("user_id = ? AND revoked_at IS NULL", user).Update("revoked_at", now).Error; e != nil {
			return e
		}
		metadata, _ := json.Marshal(map[string]string{"oldPhoneMasked": MaskedPhone(&oldPhone), "newPhoneMasked": MaskedPhone(&number)})
		return tx.Create(&AuditEvent{ID: uuid.New(), ActorUserID: &user, Action: "account.phone_changed", RequestID: newID.String(), Metadata: metadata}).Error
	})
	if err != nil {
		return err
	}
	return authErr
}

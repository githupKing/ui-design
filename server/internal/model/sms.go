package model

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"errors"
	"example.com/design-workbench/server/internal/domain"
	"example.com/design-workbench/server/internal/sms"
	"fmt"
	"github.com/google/uuid"
	"github.com/zeromicro/go-zero/core/logx"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"math/big"
	"regexp"
	"strings"
	"time"
)

type SMSChallenge struct {
	ID                   uuid.UUID `gorm:"type:uuid;primaryKey"`
	Phone, Purpose       string
	UserID               *uuid.UUID
	IPHash               string
	CodeHash             []byte
	Attempts             int
	CreatedAt, ExpiresAt time.Time
	ConsumedAt           *time.Time
}

func (SMSChallenge) TableName() string { return "sms_challenges" }
func NormalizePhone(value string) (string, error) {
	phone := strings.TrimPrefix(strings.TrimSpace(value), "+86")
	if !regexp.MustCompile(`^1[3-9][0-9]{9}$`).MatchString(phone) {
		return "", domain.Invalid("请输入中国大陆 11 位手机号")
	}
	return phone, nil
}
func MaskedPhone(phone *string) string {
	if phone == nil || len(*phone) != 11 {
		return ""
	}
	return (*phone)[:3] + "****" + (*phone)[7:]
}
func smsHash(secret, value string) []byte {
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte(value))
	return mac.Sum(nil)
}
func smsInvalid() error {
	return &domain.Error{Status: 400, Code: "SMS_INVALID", Message: "验证码无效或已过期，请重新获取"}
}
func smsLimited() error {
	return &domain.Error{Status: 429, Code: "SMS_RATE_LIMITED", Message: "验证码发送过于频繁，请稍后再试"}
}
func (r *Workbench) SendSMS(ctx context.Context, phone, purpose, ip, secret string, user *uuid.UUID, sender sms.Sender) (SMSChallenge, error) {
	var challenge SMSChallenge
	if sender == nil {
		return challenge, &domain.Error{Status: 503, Code: "SMS_UNAVAILABLE", Message: "短信登录暂未启用"}
	}
	number, e := NormalizePhone(phone)
	if e != nil {
		return challenge, e
	}
	if purpose != "signin" && purpose != "bind" && purpose != "change_old" && purpose != "change_new" {
		return challenge, smsInvalid()
	}
	if purpose != "signin" && user == nil {
		return challenge, domain.AuthRequired()
	}
	value, e := rand.Int(rand.Reader, big.NewInt(1000000))
	if e != nil {
		return challenge, e
	}
	code := fmt.Sprintf("%06d", value.Int64())
	now := time.Now().UTC()
	challenge = SMSChallenge{ID: uuid.New(), Phone: number, Purpose: purpose, UserID: user, IPHash: hex.EncodeToString(smsHash(secret, "sms-ip:"+ip)), CreatedAt: now, ExpiresAt: now.Add(5 * time.Minute)}
	challenge.CodeHash = smsHash(secret, challenge.ID.String()+":"+code)
	e = r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		// Both locks are stable across API instances; no in-memory-only sending limits.
		if e := tx.Exec("SELECT pg_advisory_xact_lock(hashtextextended(?,0))", "sms-ip:"+challenge.IPHash).Error; e != nil {
			return e
		}
		if e := tx.Exec("SELECT pg_advisory_xact_lock(hashtextextended(?,0))", "sms-phone:"+number).Error; e != nil {
			return e
		}
		if e := lockPhoneIdentity(tx, number); e != nil {
			return e
		}
		if user != nil {
			if e := lockAccount(tx, *user); e != nil {
				return e
			}
			u, e := activeUser(tx, *user)
			if e != nil {
				return e
			}
			switch purpose {
			case "bind":
				if u.Phone != nil {
					return domain.Invalid("账号已绑定手机号，请使用更换手机号")
				}
			case "change_old":
				if u.Phone == nil || *u.Phone != number {
					return domain.Invalid("原手机号已变化，请刷新后重试")
				}
			case "change_new":
				if u.Phone == nil || *u.Phone == number {
					return domain.Invalid("请输入与当前绑定不同的新手机号")
				}
				var count int64
				if e := tx.Model(&User{}).Where("phone = ?", number).Count(&count).Error; e != nil {
					return e
				}
				if count != 0 {
					return domain.Invalid("新手机号已绑定其他账号，不能直接合并")
				}
			}
		}
		var recent, daily, ipCount int64
		if e := tx.Model(&SMSChallenge{}).Where("phone = ? AND created_at > ?", number, now.Add(-time.Minute)).Count(&recent).Error; e != nil {
			return e
		}
		if recent > 0 {
			return smsLimited()
		}
		if e := tx.Model(&SMSChallenge{}).Where("phone = ? AND created_at > ?", number, now.Add(-24*time.Hour)).Count(&daily).Error; e != nil {
			return e
		}
		if daily >= 10 {
			return smsLimited()
		}
		if e := tx.Model(&SMSChallenge{}).Where("ip_hash = ? AND created_at > ?", challenge.IPHash, now.Add(-time.Hour)).Count(&ipCount).Error; e != nil {
			return e
		}
		if ipCount >= 20 {
			return smsLimited()
		}
		if e := tx.Model(&SMSChallenge{}).Where("phone = ? AND purpose = ? AND consumed_at IS NULL", number, purpose).Update("consumed_at", now).Error; e != nil {
			return e
		}
		return tx.Create(&challenge).Error
	})
	if e != nil {
		return challenge, e
	}
	// Commit the sending reservation before contacting a billable provider.
	// Cancellation/timeouts must not roll back rate limits and permit a send storm.
	if e = sender.Send(ctx, sms.Message{ChallengeID: challenge.ID.String(), Phone: number, Purpose: purpose, Code: code, ExpiresAt: challenge.ExpiresAt}); e != nil {
		cleanup, cancel := context.WithTimeout(context.WithoutCancel(ctx), 3*time.Second)
		defer cancel()
		if markErr := r.DB.WithContext(cleanup).Model(&SMSChallenge{}).Where("id = ?", challenge.ID).Updates(map[string]any{"consumed_at": time.Now().UTC(), "delivery_status": "failed"}).Error; markErr != nil {
			return challenge, markErr
		}
		var delivery *sms.DeliveryError
		if errors.As(e, &delivery) {
			logx.Errorf("SMS provider error: code=%s request=%s", delivery.Code, delivery.RequestID)
		}
		return challenge, &domain.Error{Status: 502, Code: "SMS_SEND_FAILED", Message: "验证码发送暂不可用，请稍后重试"}
	}
	record, cancel := context.WithTimeout(context.WithoutCancel(ctx), 3*time.Second)
	defer cancel()
	if err := r.DB.WithContext(record).Model(&SMSChallenge{}).Where("id = ?", challenge.ID).Update("delivery_status", "sent").Error; err != nil {
		logx.Error("SMS delivery status recording unavailable")
	}
	return challenge, nil
}
func (r *Workbench) VerifySMS(ctx context.Context, id uuid.UUID, phone, code, purpose, secret string, userID *uuid.UUID, registration bool, passwords ...string) (User, error) {
	var user User
	if purpose != "signin" && purpose != "bind" {
		return user, smsInvalid()
	}
	number, e := NormalizePhone(phone)
	if e != nil {
		return user, smsInvalid()
	}
	if !regexp.MustCompile(`^[0-9]{6}$`).MatchString(code) {
		return user, smsInvalid()
	}
	var authenticationError error
	e = r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		// All identity operations lock phones before challenges, including rebinding.
		if e := lockPhoneIdentity(tx, number); e != nil {
			return e
		}
		if userID != nil {
			if e := lockAccount(tx, *userID); e != nil {
				return e
			}
		}
		var c SMSChallenge
		e := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&c, "id = ?", id).Error
		if errors.Is(e, gorm.ErrRecordNotFound) {
			authenticationError = smsInvalid()
			return nil
		}
		if e != nil {
			return e
		}
		if c.Phone != number || c.Purpose != purpose || c.ConsumedAt != nil || c.Attempts >= 5 || !c.ExpiresAt.After(time.Now()) || (c.UserID == nil) != (userID == nil) || (userID != nil && *c.UserID != *userID) {
			authenticationError = smsInvalid()
			return nil
		}
		if subtle.ConstantTimeCompare(c.CodeHash, smsHash(secret, id.String()+":"+code)) != 1 {
			authenticationError = smsInvalid()
			return tx.Model(&c).Update("attempts", c.Attempts+1).Error
		}
		if purpose == "bind" {
			if userID == nil {
				return domain.AuthRequired()
			}
			if e = lockAccount(tx, *userID); e != nil {
				return e
			}
			user, e = activeUser(tx, *userID)
			if e != nil {
				return e
			}
			if len(passwords) == 0 || user.PasswordHash != passwords[0] {
				return domain.AuthRequired()
			}
			if user.Phone != nil {
				return domain.Invalid("账号已绑定手机号")
			}
			var count int64
			if e = tx.Model(&User{}).Where("phone = ?", number).Count(&count).Error; e != nil {
				return e
			}
			if count > 0 {
				return domain.Invalid("该手机号已绑定其他账号，请使用该手机号登录")
			}
			if e = tx.Model(&User{}).Where("id = ? AND phone IS NULL", user.ID).Update("phone", number).Error; e != nil {
				return e
			}
			user.Phone = &number
		} else {
			e = tx.Where("phone = ?", number).First(&user).Error
			if errors.Is(e, gorm.ErrRecordNotFound) {
				if !registration {
					return domain.Invalid("暂未开放注册")
				}
				user = User{ID: uuid.New(), Phone: &number, DisplayName: "设计者 " + number[7:], PasswordHash: "", NotificationMail: false}
				if e = tx.Omit("Email").Create(&user).Error; e != nil {
					return e
				}
			} else if e != nil {
				return e
			}
			if user.DisabledAt != nil {
				return domain.AuthRequired()
			}
		}
		now := time.Now().UTC()
		return tx.Model(&c).Update("consumed_at", now).Error
	})
	if e != nil {
		return user, e
	}
	return user, authenticationError
}

// Account identifiers support phone, email and an existing member's UUID.
func memberAccount(db *gorm.DB, value string) (User, error) {
	var user User
	value = strings.TrimSpace(value)
	query := db.Where("disabled_at IS NULL")
	if phone, e := NormalizePhone(value); e == nil {
		query = query.Where("phone = ?", phone)
	} else if id, e := uuid.Parse(value); e == nil {
		query = query.Where("id = ?", id)
	} else {
		query = query.Where("email = ?", strings.ToLower(value))
	}
	e := query.First(&user).Error
	if errors.Is(e, gorm.ErrRecordNotFound) {
		return user, domain.Invalid("该账号尚未注册")
	}
	return user, e
}

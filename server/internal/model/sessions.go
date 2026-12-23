package model

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"errors"
	"example.com/design-workbench/server/internal/domain"
	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"strings"
	"time"
)

type AuthSession struct {
	SSOProviderID                    *uuid.UUID
	ID, UserID                       uuid.UUID
	TokenHash, PreviousHash          []byte
	PreviousUntil                    *time.Time
	CreatedAt, ExpiresAt, LastUsedAt time.Time
	RevokedAt                        *time.Time
}

func (AuthSession) TableName() string { return "auth_sessions" }
func authHash(value string) []byte    { hash := sha256.Sum256([]byte(value)); return hash[:] }
func opaqueSecret() (string, error) {
	raw := make([]byte, 32)
	if _, err := rand.Read(raw); err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(raw), nil
}
func (r *Workbench) NewSession(ctx context.Context, user uuid.UUID, expectedPassword string, expectedPhone ...string) (AuthSession, string, error) {
	var session AuthSession
	var raw string
	err := r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var u User
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&u, "id = ? AND disabled_at IS NULL", user).Error; err != nil {
			return domain.AuthRequired()
		}
		if u.PasswordHash != expectedPassword {
			return domain.AuthRequired()
		}
		// Prevent an old-phone verification racing with rebinding from issuing a new session.
		if len(expectedPhone) > 0 && (u.Phone == nil || *u.Phone != expectedPhone[0]) {
			return domain.AuthRequired()
		}
		secret, err := opaqueSecret()
		if err != nil {
			return err
		}
		now := time.Now().UTC()
		session = AuthSession{ID: uuid.New(), UserID: user, CreatedAt: now, LastUsedAt: now, ExpiresAt: now.Add(30 * 24 * time.Hour)}
		raw = session.ID.String() + "." + secret
		session.TokenHash = authHash(raw)
		if err = tx.Where("user_id = ? AND (revoked_at IS NOT NULL OR expires_at < ?)", user, now).Delete(&AuthSession{}).Error; err != nil {
			return err
		}
		var old []AuthSession
		if err = tx.Where("user_id = ? AND revoked_at IS NULL", user).Order("created_at DESC").Find(&old).Error; err != nil {
			return err
		}
		if len(old) >= 10 {
			ids := []uuid.UUID{}
			for _, s := range old[9:] {
				ids = append(ids, s.ID)
			}
			if err = tx.Model(&AuthSession{}).Where("id IN ?", ids).Update("revoked_at", now).Error; err != nil {
				return err
			}
		}
		return tx.Create(&session).Error
	})
	return session, raw, err
}

// Rotation is deterministic for a previous token, allowing a lost refresh response
// to be retried for 30 seconds without storing a plaintext refresh token.
func (r *Workbench) RefreshSession(ctx context.Context, raw, key string) (User, AuthSession, string, error) {
	var user User
	var session AuthSession
	var next string
	parts := strings.Split(raw, ".")
	if len(parts) != 2 || len(parts[1]) != 43 {
		return user, session, "", domain.AuthRequired()
	}
	id, err := uuid.Parse(parts[0])
	if err != nil {
		return user, session, "", domain.AuthRequired()
	}
	err = r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		// Lock order matches password changes and new sessions: user, then session.
		var found AuthSession
		if err := tx.First(&found, "id = ?", id).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return domain.AuthRequired()
			}
			return err
		}
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&user, "id = ? AND disabled_at IS NULL", found.UserID).Error; err != nil {
			return domain.AuthRequired()
		}
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&session, "id = ?", id).Error; err != nil {
			return err
		}
		now := time.Now().UTC()
		if session.SSOProviderID != nil {
			var count int64
			if e := tx.Model(&AuthSession{}).Where("id=?", session.ID).Where(ssoSessionAllowed).Count(&count).Error; e != nil {
				return e
			}
			if count != 1 {
				return domain.AuthRequired()
			}
		}
		if session.RevokedAt != nil || !session.ExpiresAt.After(now) {
			return domain.AuthRequired()
		}
		hash := authHash(raw)
		current := subtle.ConstantTimeCompare(hash, session.TokenHash) == 1
		previous := session.PreviousUntil != nil && session.PreviousUntil.After(now) && subtle.ConstantTimeCompare(hash, session.PreviousHash) == 1
		if !current && !previous {
			return domain.AuthRequired()
		}
		mac := hmac.New(sha256.New, []byte(key))
		mac.Write([]byte("design-refresh-v1:" + raw))
		next = id.String() + "." + base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
		nextHash := authHash(next)
		if previous {
			if !bytes.Equal(nextHash, session.TokenHash) {
				return domain.AuthRequired()
			}
			return nil
		}
		until := now.Add(30 * time.Second)
		session.PreviousHash = session.TokenHash
		session.PreviousUntil = &until
		session.TokenHash = nextHash
		session.LastUsedAt = now
		return tx.Save(&session).Error
	})
	return user, session, next, err
}
func (r *Workbench) CheckSession(ctx context.Context, userID, sessionID string) error {
	u, err := uuid.Parse(userID)
	if err != nil {
		return domain.AuthRequired()
	}
	s, err := uuid.Parse(sessionID)
	if err != nil {
		return domain.AuthRequired()
	}
	var count int64
	err = r.DB.WithContext(ctx).Model(&AuthSession{}).Where(ssoSessionAllowed).Where("id = ? AND user_id = ? AND revoked_at IS NULL AND expires_at > ? AND EXISTS (SELECT 1 FROM app_users u WHERE u.id = auth_sessions.user_id AND u.disabled_at IS NULL)", s, u, time.Now()).Count(&count).Error
	if err != nil {
		return err
	}
	if count != 1 {
		return domain.AuthRequired()
	}
	return nil
}
func (r *Workbench) RevokeSession(ctx context.Context, user, session uuid.UUID) error {
	return r.DB.WithContext(ctx).Model(&AuthSession{}).Where("id = ? AND user_id = ? AND revoked_at IS NULL", session, user).Update("revoked_at", time.Now().UTC()).Error
}
func (r *Workbench) ChangePassword(ctx context.Context, user uuid.UUID, expected, newHash string) error {
	return r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var u User
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&u, "id = ? AND disabled_at IS NULL", user).Error; err != nil {
			return domain.AuthRequired()
		}
		if u.PasswordHash != expected {
			return domain.AuthRequired()
		}
		if err := tx.Model(&u).Updates(map[string]any{"password_hash": newHash, "recovery_hash": nil}).Error; err != nil {
			return err
		}
		if err := tx.Model(&MailToken{}).Where("user_id = ? AND used_at IS NULL", user).Update("used_at", time.Now().UTC()).Error; err != nil {
			return err
		}
		return tx.Model(&AuthSession{}).Where("user_id = ? AND revoked_at IS NULL", user).Update("revoked_at", time.Now().UTC()).Error
	})
}
func (r *Workbench) GenerateRecovery(ctx context.Context, user uuid.UUID, expected string) (string, error) {
	raw, err := opaqueSecret()
	if err != nil {
		return "", err
	}
	result := r.DB.WithContext(ctx).Model(&User{}).Where("id = ? AND password_hash = ? AND disabled_at IS NULL", user, expected).Update("recovery_hash", authHash(raw))
	if result.Error != nil {
		return "", result.Error
	}
	if result.RowsAffected != 1 {
		return "", domain.AuthRequired()
	}
	return raw, nil
}
func (r *Workbench) RecoverPassword(ctx context.Context, email, code, newHash string) error {
	return r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var user User
		err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&user, "email = ? AND disabled_at IS NULL", email).Error
		if err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return domain.AuthRequired()
			}
			return err
		}
		if strings.HasPrefix(code, "email.") {
			if err = consumeMailToken(tx, user.ID, "recover", code); err != nil {
				return err
			}
		} else if len(code) != 43 || len(user.RecoveryHash) != 32 || subtle.ConstantTimeCompare(authHash(code), user.RecoveryHash) != 1 {
			return domain.AuthRequired()
		}
		if err = tx.Model(&user).Updates(map[string]any{"password_hash": newHash, "recovery_hash": nil}).Error; err != nil {
			return err
		}
		if err := tx.Model(&MailToken{}).Where("user_id = ? AND used_at IS NULL", user.ID).Update("used_at", time.Now().UTC()).Error; err != nil {
			return err
		}
		return tx.Model(&AuthSession{}).Where("user_id = ? AND revoked_at IS NULL", user.ID).Update("revoked_at", time.Now().UTC()).Error
	})
}

const ssoSessionAllowed = `(sso_provider_id IS NULL OR EXISTS(SELECT 1 FROM sso_providers p JOIN organizations o ON o.id=p.organization_id WHERE p.id=auth_sessions.sso_provider_id AND p.enabled=true AND (o.owner_id=auth_sessions.user_id OR EXISTS(SELECT 1 FROM organization_members m WHERE m.organization_id=o.id AND m.user_id=auth_sessions.user_id AND m.status='active'))))`

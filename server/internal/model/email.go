package model

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"errors"
	"example.com/design-workbench/server/internal/domain"
	"fmt"
	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"strings"
	"time"
)

type MailToken struct {
	ID, UserID           uuid.UUID
	Purpose              string
	TokenHash            []byte
	CreatedAt, ExpiresAt time.Time
	UsedAt               *time.Time
}

func (MailToken) TableName() string { return "mail_tokens" }

type MailJob struct {
	ID, UserID             uuid.UUID
	Kind                   string
	TokenID, CommentID     *uuid.UUID
	CreatedAt, AvailableAt time.Time
	Attempts               int
	SentAt                 *time.Time
	LastError              string
}

func (MailJob) TableName() string { return "mail_jobs" }

type MailMessage struct {
	ID                uuid.UUID
	To, Subject, Body string
}

// The outbox stores token identifiers only, never reusable plaintext recovery credentials.
func emailCode(token MailToken, key string) string {
	mac := hmac.New(sha256.New, []byte(key))
	mac.Write([]byte("design-email-v1:" + token.Purpose + ":" + token.UserID.String() + ":" + token.ID.String()))
	return "email." + token.ID.String() + "." + base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
}
func (r *Workbench) RequestMailToken(ctx context.Context, email, purpose, key string) error {
	if !r.MailEnabled {
		return domain.DependencyUnavailable(nil)
	}
	if purpose != "verify" && purpose != "recover" {
		return domain.InvalidRequest()
	}
	return r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var user User
		err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("email = ? AND disabled_at IS NULL", email).First(&user).Error
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil
		}
		if err != nil {
			return err
		}
		if purpose == "recover" && user.EmailVerifiedAt == nil || purpose == "verify" && user.EmailVerifiedAt != nil {
			return nil
		}
		now := time.Now().UTC()
		var recent int64
		if err = tx.Model(&MailToken{}).Where("user_id = ? AND created_at > ?", user.ID, now.Add(-time.Hour)).Count(&recent).Error; err != nil {
			return err
		}
		if recent >= 5 {
			return nil
		}
		if err = tx.Model(&MailToken{}).Where("user_id = ? AND created_at > ?", user.ID, now.Add(-time.Minute)).Count(&recent).Error; err != nil {
			return err
		}
		if recent > 0 {
			return nil
		}
		if err = tx.Model(&MailToken{}).Where("user_id = ? AND purpose = ? AND used_at IS NULL", user.ID, purpose).Update("used_at", now).Error; err != nil {
			return err
		}
		lifetime := time.Hour
		if purpose == "recover" {
			lifetime = 15 * time.Minute
		}
		token := MailToken{ID: uuid.New(), UserID: user.ID, Purpose: purpose, CreatedAt: now, ExpiresAt: now.Add(lifetime)}
		token.TokenHash = authHash(emailCode(token, key))
		if err = tx.Create(&token).Error; err != nil {
			return err
		}
		return tx.Create(&MailJob{ID: uuid.New(), UserID: user.ID, Kind: purpose, TokenID: &token.ID, CreatedAt: now, AvailableAt: now}).Error
	})
}
func consumeMailToken(tx *gorm.DB, user uuid.UUID, purpose, code string) error {
	parts := strings.Split(code, ".")
	if len(parts) != 3 || parts[0] != "email" || len(parts[2]) != 43 {
		return domain.AuthRequired()
	}
	id, err := uuid.Parse(parts[1])
	if err != nil {
		return domain.AuthRequired()
	}
	var token MailToken
	err = tx.Where("id = ? AND user_id = ? AND purpose = ? AND used_at IS NULL AND expires_at > ?", id, user, purpose, time.Now()).First(&token).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return domain.AuthRequired()
	}
	if err != nil {
		return err
	}
	if subtle.ConstantTimeCompare(authHash(code), token.TokenHash) != 1 {
		return domain.AuthRequired()
	}
	return tx.Model(&token).Update("used_at", time.Now().UTC()).Error
}
func (r *Workbench) VerifyEmail(ctx context.Context, userID uuid.UUID, code string) error {
	return r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var user User
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("id = ? AND disabled_at IS NULL", userID).First(&user).Error; err != nil {
			return domain.AuthRequired()
		}
		if err := consumeMailToken(tx, userID, "verify", code); err != nil {
			return err
		}
		return tx.Model(&user).Update("email_verified_at", time.Now().UTC()).Error
	})
}
func (r *Workbench) EmailNotifications(ctx context.Context, user uuid.UUID, enabled bool) error {
	result := r.DB.WithContext(ctx).Model(&User{}).Where("id = ? AND disabled_at IS NULL AND (? = false OR email_verified_at IS NOT NULL)", user, enabled).Update("notification_mail", enabled)
	if result.Error != nil {
		return result.Error
	}
	if result.RowsAffected != 1 {
		return domain.Invalid("请先完成邮箱验证")
	}
	return nil
}
func enqueueCommentEmail(tx *gorm.DB, user, comment uuid.UUID) error {
	var count int64
	if err := tx.Model(&User{}).Where("id = ? AND disabled_at IS NULL AND email_verified_at IS NOT NULL AND notification_mail", user).Count(&count).Error; err != nil {
		return err
	}
	if count != 1 {
		return nil
	}
	if err := tx.Model(&MailJob{}).Where("user_id = ? AND kind = 'comment' AND created_at > ?", user, time.Now().Add(-time.Hour)).Count(&count).Error; err != nil {
		return err
	}
	if count >= 100 {
		return nil
	}
	now := time.Now().UTC()
	return tx.Create(&MailJob{ID: uuid.New(), UserID: user, Kind: "comment", CommentID: &comment, CreatedAt: now, AvailableAt: now.Add(30 * time.Second)}).Error
}
func (r *Workbench) ClaimMail(ctx context.Context) (MailJob, error) { return r.claimMail(ctx, nil) }
func (r *Workbench) claimMail(ctx context.Context, onlyUser *uuid.UUID) (MailJob, error) {
	var job MailJob
	err := r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		query := tx
		if onlyUser != nil {
			query = query.Where("user_id = ?", *onlyUser)
		}
		if err := query.Clauses(clause.Locking{Strength: "UPDATE", Options: "SKIP LOCKED"}).Where("sent_at IS NULL AND attempts < 5 AND available_at <= ?", time.Now()).Order("available_at, id").First(&job).Error; err != nil {
			return err
		}
		job.Attempts++
		job.AvailableAt = time.Now().Add(2 * time.Minute)
		return tx.Save(&job).Error
	})
	return job, err
}
func (r *Workbench) MailContent(ctx context.Context, job MailJob, key, baseURL string) (MailMessage, error) {
	message := MailMessage{ID: job.ID}
	db := r.DB.WithContext(ctx)
	var user User
	if err := db.Where("id = ? AND disabled_at IS NULL", job.UserID).First(&user).Error; err != nil {
		return message, err
	}
	message.To = user.Email
	if job.Kind == "comment" {
		if !user.NotificationMail || user.EmailVerifiedAt == nil {
			return message, gorm.ErrRecordNotFound
		}
		var note NotificationItem
		result := notificationQuery(db, user.ID).Where("c.id = ? AND n.read_at IS NULL", job.CommentID).Select("n.id,c.file_id,c.thread_id,f.name AS file_name,a.display_name AS author,c.content,n.kind,n.read_at,n.created_at").Limit(1).Scan(&note)
		if result.Error != nil {
			return message, result.Error
		}
		if result.RowsAffected == 0 {
			return message, gorm.ErrRecordNotFound
		}
		message.Subject = "界舟设计 · 文件有新的评论"
		message.Body = fmt.Sprintf("%s 在文件「%s」中提及或回复了你：\n\n%s\n\n查看话题：%s/editor/%s?comments=1&thread=%s\n\n可在账号安全页面关闭评论邮件提醒。", note.Author, note.FileName, note.Content, strings.TrimRight(baseURL, "/"), note.FileID, note.ThreadID)
		return message, nil
	}
	var token MailToken
	if err := db.Where("id = ? AND user_id = ? AND purpose = ? AND used_at IS NULL AND expires_at > ?", job.TokenID, job.UserID, job.Kind, time.Now()).First(&token).Error; err != nil {
		return message, err
	}
	code := emailCode(token, key)
	if subtle.ConstantTimeCompare(authHash(code), token.TokenHash) != 1 {
		return message, gorm.ErrRecordNotFound
	}
	if job.Kind == "recover" {
		message.Subject = "界舟设计密码恢复"
		message.Body = "在登录页选择恢复账号，使用下面的一次性邮件恢复码重设密码（15 分钟内有效）：\n\n" + code + "\n\n" + strings.TrimRight(baseURL, "/") + "/login\n\n若不是你本人发起，请忽略此邮件。"
	} else {
		message.Subject = "验证界舟设计邮箱"
		message.Body = "在账号安全页面粘贴下面的邮箱验证码（1 小时内有效，仅可使用一次）：\n\n" + code + "\n\n" + strings.TrimRight(baseURL, "/") + "/settings\n\n若不是你本人发起，请忽略此邮件。"
	}
	return message, nil
}
func (r *Workbench) FinishMail(ctx context.Context, job MailJob, deliveryErr error) error {
	updates := map[string]any{"last_error": ""}
	if deliveryErr == nil || errors.Is(deliveryErr, gorm.ErrRecordNotFound) {
		updates["sent_at"] = time.Now().UTC()
		if deliveryErr != nil {
			updates["last_error"] = "canceled"
		}
	} else {
		updates["last_error"] = "delivery_failed"
		updates["available_at"] = time.Now().Add(time.Duration(1<<job.Attempts) * time.Minute)
	}
	return r.DB.WithContext(ctx).Model(&MailJob{}).Where("id = ? AND attempts = ? AND sent_at IS NULL", job.ID, job.Attempts).Updates(updates).Error
}

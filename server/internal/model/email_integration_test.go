package model

import (
	"context"
	"errors"
	"github.com/google/uuid"
	"gorm.io/gorm"
	"strings"
	"testing"
	"time"
)

func TestEmailLifecycleIntegration(t *testing.T) {
	r, ids := depthDB(t)
	r.MailEnabled = true
	ctx := context.Background()
	key := strings.Repeat("preview-key-", 4)
	user, _ := r.User(ctx, ids[0])
	other, _ := r.User(ctx, ids[1])
	must := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	deny := func(err error) {
		t.Helper()
		if err == nil {
			t.Fatal("invalid email action accepted")
		}
	}
	deny(r.EmailNotifications(ctx, user.ID, true))
	must(r.RequestMailToken(ctx, user.Email, "verify", key))
	var token MailToken
	must(r.DB.Where("user_id = ?", user.ID).First(&token).Error)
	var job MailJob
	must(r.DB.Where("token_id = ?", token.ID).First(&job).Error)
	message, err := r.MailContent(ctx, job, key, "http://test.invalid")
	must(err)
	code := emailCode(token, key)
	if !strings.Contains(message.Body, code) || len(code) != 86 {
		t.Fatal("wrong verification mail")
	}
	deny(r.VerifyEmail(ctx, other.ID, code))
	deny(r.VerifyEmail(ctx, user.ID, code+"x"))
	must(r.DB.Model(&token).Update("expires_at", time.Now().Add(-time.Minute)).Error)
	deny(r.VerifyEmail(ctx, user.ID, code))
	must(r.DB.Model(&token).Update("expires_at", time.Now().Add(time.Hour)).Error)
	must(r.VerifyEmail(ctx, user.ID, code))
	deny(r.VerifyEmail(ctx, user.ID, code))
	must(r.EmailNotifications(ctx, user.ID, true))
	_, err = r.MailContent(ctx, job, key, "http://test.invalid")
	if !errors.Is(err, gorm.ErrRecordNotFound) {
		t.Fatal("consumed verification still deliverable")
	}
	must(r.FinishMail(ctx, job, gorm.ErrRecordNotFound))
	// Move only this test token's timestamp to exercise recovery without a real-time wait.
	must(r.DB.Model(&token).Update("created_at", time.Now().Add(-2*time.Minute)).Error)
	must(r.RequestMailToken(ctx, user.Email, "recover", key))
	var recovery MailToken
	must(r.DB.Where("user_id = ? AND purpose = 'recover'", user.ID).First(&recovery).Error)
	session, _, err := r.NewSession(ctx, user.ID, user.PasswordHash)
	must(err)
	must(r.RecoverPassword(ctx, user.Email, emailCode(recovery, key), "new-test-hash"))
	deny(r.CheckSession(ctx, user.ID.String(), session.ID.String()))
	deny(r.RecoverPassword(ctx, user.Email, emailCode(recovery, key), "repeat-hash"))
	updated, err := r.User(ctx, user.ID)
	must(err)
	if updated.PasswordHash != "new-test-hash" || len(updated.RecoveryHash) > 0 {
		t.Fatal("password recovery did not revoke old credentials")
	}
	must(r.RequestMailToken(ctx, other.Email, "recover", key))
	var count int64
	must(r.DB.Model(&MailToken{}).Where("user_id = ?", other.ID).Count(&count).Error)
	if count != 0 {
		t.Fatal("unverified recovery queued")
	}
	file, err := r.CreateFile(ctx, user.ID, uuid.New(), "Email comments")
	must(err)
	must(r.AddMember(ctx, user.ID, file.ID, other.Email, "viewer"))
	must(r.DB.Model(&User{}).Where("id = ?", other.ID).Updates(map[string]any{"email_verified_at": time.Now(), "notification_mail": true}).Error)
	input := CommentInput{ID: uuid.New(), ThreadID: uuid.New(), Content: "邮件提醒验收", Mentions: []uuid.UUID{other.ID}, PageID: "page_main"}
	must(r.AddComment(ctx, user.ID, file.ID, input))
	must(r.AddComment(ctx, user.ID, file.ID, input))
	var comment MailJob
	must(r.DB.Where("user_id = ? AND kind = 'comment'", other.ID).First(&comment).Error)
	message, err = r.MailContent(ctx, comment, key, "http://test.invalid")
	must(err)
	if !strings.Contains(message.Body, "thread="+input.ThreadID.String()) {
		t.Fatal("comment mail has no deep link")
	}
	must(r.RemoveMember(ctx, user.ID, file.ID, other.ID))
	_, err = r.MailContent(ctx, comment, key, "http://test.invalid")
	if !errors.Is(err, gorm.ErrRecordNotFound) {
		t.Fatal("revoked member receives queued mail")
	}
	must(r.DB.Model(&MailJob{}).Where("user_id IN ?", ids).Update("sent_at", time.Now()).Error)
	fresh := MailJob{ID: uuid.New(), UserID: user.ID, Kind: "recover", TokenID: &recovery.ID, CreatedAt: time.Now(), AvailableAt: time.Now()}
	must(r.DB.Create(&fresh).Error)
	claimed, err := r.claimMail(ctx, &user.ID)
	must(err)
	if claimed.ID != fresh.ID || claimed.Attempts != 1 {
		t.Fatal("mail lease incorrect")
	}
	_, err = r.claimMail(ctx, &user.ID)
	if !errors.Is(err, gorm.ErrRecordNotFound) {
		t.Fatal("mail claimed twice during lease")
	}
}

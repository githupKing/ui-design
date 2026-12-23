package model

import (
	"context"
	"errors"
	"example.com/design-workbench/server/internal/sms"
	"fmt"
	"strconv"
	"sync"
	"testing"
	"time"
)

type previewCapture struct {
	mu       sync.Mutex
	messages map[string]sms.Message
	fail     bool
}

func (p *previewCapture) Send(_ context.Context, m sms.Message) error {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.fail {
		return errors.New("preview write failed")
	}
	p.messages[m.ChallengeID] = m
	return nil
}
func (p *previewCapture) code(c SMSChallenge) string {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.messages[c.ID.String()].Code
}
func TestSMSAuthenticationIntegration(t *testing.T) {
	r, ids := depthDB(t)
	ctx := context.Background()
	sender := &previewCapture{messages: map[string]sms.Message{}}
	secret := "sms-test-secret-at-least-thirty-two-characters"
	phones := []string{"19900000001", "19900000002", "19900000003", "19900000004"}
	t.Cleanup(func() {
		r.DB.Where("phone IN ?", phones).Delete(&SMSChallenge{})
		r.DB.Where("phone IN ? AND id NOT IN ?", phones, ids).Delete(&User{})
	})
	must := func(e error) {
		t.Helper()
		if e != nil {
			t.Fatal(e)
		}
	}
	deny := func(e error) {
		t.Helper()
		if e == nil {
			t.Fatal("invalid SMS operation accepted")
		}
	}
	_, e := r.SendSMS(ctx, phones[0], "signin", "test-ip", secret, nil, nil)
	deny(e)
	c, e := r.SendSMS(ctx, "+86"+phones[0], "signin", "test-ip", secret, nil, sender)
	must(e)
	if len(c.CodeHash) != 32 || len(sender.code(c)) != 6 {
		t.Fatal("OTP storage or generation")
	}
	_, e = r.SendSMS(ctx, phones[0], "signin", "test-ip", secret, nil, sender)
	deny(e)
	code := sender.code(c)
	var wg sync.WaitGroup
	var mu sync.Mutex
	var users []User
	for i := 0; i < 8; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			u, e := r.VerifySMS(ctx, c.ID, phones[0], code, "signin", secret, nil, true)
			if e == nil {
				mu.Lock()
				users = append(users, u)
				mu.Unlock()
			}
		}()
	}
	wg.Wait()
	if len(users) != 1 {
		t.Fatalf("OTP replay accepted %d times", len(users))
	}
	first := users[0]
	if first.Email != "" || first.Phone == nil || first.PasswordHash != "" {
		t.Fatal("SMS-only account is not passwordless")
	}
	must(r.DB.Model(&SMSChallenge{}).Where("id = ?", c.ID).Update("created_at", time.Now().Add(-2*time.Minute)).Error)
	next, e := r.SendSMS(ctx, phones[0], "signin", "test-ip", secret, nil, sender)
	must(e)
	same, e := r.VerifySMS(ctx, next.ID, phones[0], sender.code(next), "signin", secret, nil, false)
	must(e)
	if same.ID != first.ID {
		t.Fatal("SMS login created a duplicate account")
	}
	bad, e := r.SendSMS(ctx, phones[1], "signin", "test-ip", secret, nil, sender)
	must(e)
	numeric, _ := strconv.Atoi(sender.code(bad))
	wrong := fmt.Sprintf("%06d", (numeric+1)%1000000)
	for i := 0; i < 5; i++ {
		_, e = r.VerifySMS(ctx, bad.ID, phones[1], wrong, "signin", secret, nil, true)
		deny(e)
	}
	_, e = r.VerifySMS(ctx, bad.ID, phones[1], sender.code(bad), "signin", secret, nil, true)
	deny(e)
	var stored SMSChallenge
	must(r.DB.First(&stored, "id = ?", bad.ID).Error)
	if stored.Attempts != 5 {
		t.Fatal("failed attempt counter rolled back")
	}
	bind, e := r.SendSMS(ctx, phones[2], "bind", "test-ip", secret, &ids[0], sender)
	must(e)
	_, e = r.VerifySMS(ctx, bind.ID, phones[2], sender.code(bind), "signin", secret, nil, true)
	deny(e)
	_, e = r.VerifySMS(ctx, bind.ID, phones[2], sender.code(bind), "bind", secret, &ids[1], false, "test-only")
	deny(e)
	_, e = r.VerifySMS(ctx, bind.ID, phones[2], sender.code(bind), "bind", secret, &ids[0], false, "wrong-hash")
	deny(e)
	linked, e := r.VerifySMS(ctx, bind.ID, phones[2], sender.code(bind), "bind", secret, &ids[0], false, "test-only")
	must(e)
	if linked.ID != ids[0] || linked.Email == "" {
		t.Fatal("binding replaced legacy account")
	}
	must(r.DB.Model(&SMSChallenge{}).Where("id = ?", bind.ID).Update("created_at", time.Now().Add(-2*time.Minute)).Error)
	login, e := r.SendSMS(ctx, phones[2], "signin", "test-ip", secret, nil, sender)
	must(e)
	linked, e = r.VerifySMS(ctx, login.ID, phones[2], sender.code(login), "signin", secret, nil, false)
	must(e)
	if linked.ID != ids[0] {
		t.Fatal("bound phone did not login to legacy account")
	}
	account, e := memberAccount(r.DB, phones[0])
	must(e)
	if account.ID != first.ID {
		t.Fatal("phone team invitation lookup")
	}
	sender.fail = true
	failed, e := r.SendSMS(ctx, phones[3], "signin", "test-ip", secret, nil, sender)
	deny(e)
	var count int64
	must(r.DB.Model(&SMSChallenge{}).Where("phone = ?", phones[3]).Count(&count).Error)
	if count != 1 {
		t.Fatal("failed delivery lost its sending reservation")
	}
	var failedRow SMSChallenge
	must(r.DB.First(&failedRow, "id = ?", failed.ID).Error)
	if failedRow.ConsumedAt == nil {
		t.Fatal("failed delivery left a usable challenge")
	}
	_, e = r.SendSMS(ctx, phones[3], "signin", "test-ip", secret, nil, sender)
	deny(e)
	// Advance only this fixture's sending timestamp instead of waiting a minute.
	must(r.DB.Model(&SMSChallenge{}).Where("id = ?", failed.ID).Update("created_at", time.Now().Add(-2*time.Minute)).Error)
	sender.fail = false
	last, e := r.SendSMS(ctx, phones[3], "signin", "test-ip", secret, nil, sender)
	must(e)
	_, e = r.VerifySMS(ctx, last.ID, phones[3], sender.code(last), "signin", secret, nil, false)
	deny(e)
	must(r.DB.Model(&SMSChallenge{}).Where("id = ?", last.ID).Update("expires_at", time.Now().Add(-time.Second)).Error)
	_, e = r.VerifySMS(ctx, last.ID, phones[3], sender.code(last), "signin", secret, nil, true)
	deny(e)
}

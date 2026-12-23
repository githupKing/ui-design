package svc

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"example.com/design-workbench/server/internal/model"
	"example.com/design-workbench/server/internal/sso"
	"github.com/google/uuid"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestWebhookSignatureAndNetworkBoundary(t *testing.T) {
	delivery := model.WebhookDelivery{ID: uuid.New(), Payload: []byte(`{"action":"file.created","subject":"qa"}`)}
	secret := "test-only-webhook-secret"
	received := false
	receiver := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		mac := hmac.New(sha256.New, []byte(secret))
		mac.Write([]byte(r.Header.Get("X-Jiezhou-Timestamp") + "."))
		mac.Write(body)
		if r.Header.Get("X-Jiezhou-Signature") != "sha256="+hex.EncodeToString(mac.Sum(nil)) || r.Header.Get("X-Jiezhou-Delivery") != delivery.ID.String() {
			t.Error("invalid webhook signature")
		}
		received = true
		w.WriteHeader(204)
	}))
	defer receiver.Close()
	client, e := sso.New("https://design.example.test", "test-only-secret", receiver.URL)
	if e != nil {
		t.Fatal(e)
	}
	cipher, e := client.Seal(sso.Config{Kind: "webhook", ClientSecret: secret})
	if e != nil {
		t.Fatal(e)
	}
	service := &ServiceContext{SSO: client, Integrations: client}
	hook := model.OrganizationWebhook{URL: receiver.URL, SecretCipher: cipher}
	if status := service.deliverWebhook(context.Background(), delivery, hook); status != 204 || !received {
		t.Fatal("webhook not delivered", status)
	}
	blocked, e := sso.New("https://design.example.test", "test-only-secret", "")
	if e != nil {
		t.Fatal(e)
	}
	service.Integrations = blocked
	received = false
	if status := service.deliverWebhook(context.Background(), delivery, hook); status != 0 || received {
		t.Fatal("private network hook accepted")
	}
}

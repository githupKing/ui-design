package svc

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"example.com/design-workbench/server/internal/model"
	"io"
	"net/http"
	"strconv"
	"sync"
	"time"
)

func (s *ServiceContext) deliverWebhook(ctx context.Context, delivery model.WebhookDelivery, hook model.OrganizationWebhook) int {
	secret, e := s.SSO.Open(hook.SecretCipher)
	if e != nil {
		return 0
	}
	timestamp := strconv.FormatInt(time.Now().Unix(), 10)
	mac := hmac.New(sha256.New, []byte(secret.ClientSecret))
	mac.Write([]byte(timestamp + "."))
	mac.Write(delivery.Payload)
	request, e := http.NewRequestWithContext(ctx, "POST", hook.URL, bytes.NewReader(delivery.Payload))
	if e != nil {
		return 0
	}
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("X-Jiezhou-Delivery", delivery.ID.String())
	request.Header.Set("X-Jiezhou-Timestamp", timestamp)
	request.Header.Set("X-Jiezhou-Signature", "sha256="+hex.EncodeToString(mac.Sum(nil)))
	response, e := s.Integrations.HTTP.Do(request)
	if e != nil {
		return 0
	}
	defer response.Body.Close()
	_, _ = io.Copy(io.Discard, io.LimitReader(response.Body, 4096))
	return response.StatusCode
}
func (s *ServiceContext) startWebhooks() {
	ctx, cancel := context.WithCancel(context.Background())
	var done sync.WaitGroup
	done.Add(1)
	go func() {
		defer done.Done()
		timer := time.NewTicker(5 * time.Second)
		defer timer.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-timer.C:
				for i := 0; i < 3; i++ {
					delivery, hook, e := s.Workbench.ClaimWebhook(ctx)
					if e != nil {
						break
					}
					call, stop := context.WithTimeout(ctx, 10*time.Second)
					status := s.deliverWebhook(call, delivery, hook)
					stop()
					if ctx.Err() != nil {
						return
					}
					_ = s.Workbench.FinishWebhook(ctx, delivery, status)
				}
			}
		}
	}()
	s.closeWebhooks = func() { cancel(); done.Wait() }
}

package enterprise

import (
	"context"
	"encoding/json"
	"example.com/design-workbench/server/internal/domain"
	"example.com/design-workbench/server/internal/model"
	"example.com/design-workbench/server/internal/sso"
	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"
	"time"
)

func listWebhooks(ctx context.Context, s *svc.ServiceContext, q *types.OrganizationReq) (*types.WebhooksResp, error) {
	u, e := actor(ctx)
	if e != nil {
		return nil, e
	}
	org, e := id(q.OrganizationId)
	if e != nil {
		return nil, e
	}
	all, e := s.Workbench.Webhooks(ctx, u, org)
	if e != nil {
		return nil, e
	}
	result := &types.WebhooksResp{Items: []types.WebhookInfo{}}
	for _, h := range all {
		events := []string{}
		json.Unmarshal(h.Events, &events)
		result.Items = append(result.Items, types.WebhookInfo{Id: h.ID.String(), Name: h.Name, Url: h.URL, Events: events, Enabled: h.Enabled})
	}
	return result, nil
}
func saveWebhook(ctx context.Context, s *svc.ServiceContext, q *types.SaveWebhookReq) (*types.WebhookSecretResp, error) {
	u, e := actor(ctx)
	if e != nil {
		return nil, e
	}
	org, e := id(q.OrganizationId)
	if e != nil {
		return nil, e
	}
	hook, e := id(q.WebhookId)
	if e != nil {
		return nil, e
	}
	all, e := s.Workbench.Webhooks(ctx, u, org)
	if e != nil {
		return nil, e
	}
	if e = s.Integrations.CheckURL(q.Url); e != nil {
		return nil, domain.Invalid("集成地址需要使用 HTTPS；内部测试地址需由服务器单独配置")
	}
	exists := false
	for _, h := range all {
		if h.ID == hook {
			exists = true
		}
	}
	secret := ""
	var cipher []byte
	if !exists || q.RotateSecret {
		secret = sso.Random()
		cipher, e = s.SSO.Seal(sso.Config{Kind: "webhook", ClientSecret: secret})
		if e != nil {
			return nil, e
		}
	}
	events, _ := json.Marshal(q.Events)
	e = s.Workbench.SaveWebhook(ctx, u, model.OrganizationWebhook{ID: hook, OrganizationID: org, Name: q.Name, URL: q.Url, Events: events, Enabled: q.Enabled, SecretCipher: cipher})
	if e != nil {
		return nil, e
	}
	return &types.WebhookSecretResp{Secret: secret}, nil
}
func webhookDeliveries(ctx context.Context, s *svc.ServiceContext, q *types.WebhookDeliveriesReq) (*types.WebhookDeliveriesResp, error) {
	u, e := actor(ctx)
	if e != nil {
		return nil, e
	}
	org, e := id(q.OrganizationId)
	if e != nil {
		return nil, e
	}
	hook, e := id(q.WebhookId)
	if e != nil {
		return nil, e
	}
	items, e := s.Workbench.WebhookDeliveries(ctx, u, org, hook)
	if e != nil {
		return nil, e
	}
	result := &types.WebhookDeliveriesResp{Items: []types.WebhookDeliveryInfo{}}
	for _, d := range items {
		result.Items = append(result.Items, types.WebhookDeliveryInfo{Id: d.ID.String(), Status: d.Status, Attempts: d.Attempts, LastStatus: d.LastStatus, CreatedAt: d.CreatedAt.UTC().Format(time.RFC3339)})
	}
	return result, nil
}
func retryWebhook(ctx context.Context, s *svc.ServiceContext, q *types.RetryWebhookReq) error {
	u, e := actor(ctx)
	if e != nil {
		return e
	}
	org, e := id(q.OrganizationId)
	if e != nil {
		return e
	}
	delivery, e := id(q.DeliveryId)
	if e != nil {
		return e
	}
	return s.Workbench.RetryWebhook(ctx, u, org, delivery)
}

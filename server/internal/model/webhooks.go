package model

import (
	"context"
	"encoding/json"
	"errors"
	"example.com/design-workbench/server/internal/domain"
	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"strings"
	"time"
)

type OrganizationWebhook struct {
	ID, OrganizationID   uuid.UUID
	Name, URL            string
	Events               json.RawMessage `gorm:"type:jsonb"`
	Enabled              bool
	SecretCipher         []byte
	CreatedAt, UpdatedAt time.Time
}
type WebhookDelivery struct {
	ID, WebhookID           uuid.UUID
	Payload                 json.RawMessage `gorm:"type:jsonb"`
	Status                  string
	Attempts, LastStatus    int
	NextAt, CreatedAt       time.Time
	LeaseUntil, DeliveredAt *time.Time
	LeaseToken              *uuid.UUID
}

func (r *Workbench) Webhooks(ctx context.Context, user, orgID uuid.UUID) ([]OrganizationWebhook, error) {
	db := r.DB.WithContext(ctx)
	if _, e := orgAccess(db, user, orgID, true, false); e != nil {
		return nil, e
	}
	items := []OrganizationWebhook{}
	e := db.Where("organization_id=?", orgID).Order("created_at,id").Find(&items).Error
	return items, e
}
func (r *Workbench) SaveWebhook(ctx context.Context, user uuid.UUID, hook OrganizationWebhook) error {
	if !validTeamName(hook.Name) || len(hook.URL) > 2048 || hook.ID == uuid.Nil {
		return domain.Invalid("集成信息无效")
	}
	var events []string
	if e := json.Unmarshal(hook.Events, &events); e != nil || len(events) == 0 || len(events) > 7 {
		return domain.Invalid("请选择事件类型")
	}
	allowed := map[string]bool{"file": true, "library": true, "member": true, "team": true, "sso": true, "organization": true, "department": true}
	for _, event := range events {
		if !allowed[event] {
			return domain.Invalid("不支持的集成事件")
		}
	}
	return r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		org, e := orgAccess(tx, user, hook.OrganizationID, true, true)
		if e != nil {
			return e
		}
		if org.Role != "owner" {
			return domain.NotFound()
		}
		var old OrganizationWebhook
		e = tx.First(&old, "id=?", hook.ID).Error
		if e == nil && old.OrganizationID != hook.OrganizationID {
			return domain.NotFound()
		}
		if e != nil && !errors.Is(e, gorm.ErrRecordNotFound) {
			return e
		}
		var count int64
		if e = tx.Model(&OrganizationWebhook{}).Where("organization_id=? AND id<>?", hook.OrganizationID, hook.ID).Count(&count).Error; e != nil {
			return e
		}
		if count >= 10 {
			return domain.Invalid("组织最多 10 个集成端点")
		}
		if len(hook.SecretCipher) == 0 {
			hook.SecretCipher = old.SecretCipher
		}
		if len(hook.SecretCipher) == 0 {
			return domain.Invalid("签名密钥未配置")
		}
		if e = tx.Clauses(clause.OnConflict{Columns: []clause.Column{{Name: "id"}}, DoUpdates: clause.Assignments(map[string]any{"name": hook.Name, "url": hook.URL, "events": hook.Events, "enabled": hook.Enabled, "secret_cipher": hook.SecretCipher, "updated_at": time.Now().UTC()})}).Create(&hook).Error; e != nil {
			return e
		}
		if !hook.Enabled {
			if e = tx.Model(&WebhookDelivery{}).Where("webhook_id=? AND status='pending'", hook.ID).Update("status", "cancelled").Error; e != nil {
				return e
			}
		}
		return orgAudit(tx, org.ID, user, "integration.configured", hook.ID.String())
	})
}
func enqueueOrgWebhooks(tx *gorm.DB, event OrganizationAudit) error {
	family := strings.SplitN(event.Action, ".", 2)[0]
	if family == "integration" {
		return nil
	}
	hooks := []OrganizationWebhook{}
	if e := tx.Where("organization_id=? AND enabled=true AND events @> ?::jsonb", event.OrganizationID, `["`+family+`"]`).Find(&hooks).Error; e != nil {
		return e
	}
	for _, hook := range hooks {
		raw, _ := json.Marshal(map[string]any{"id": event.ID.String(), "organizationId": event.OrganizationID.String(), "action": event.Action, "subject": event.Subject, "actorId": event.ActorID, "occurredAt": event.CreatedAt.UTC().Format(time.RFC3339Nano)})
		if e := tx.Create(&WebhookDelivery{ID: uuid.New(), WebhookID: hook.ID, Payload: raw, Status: "pending", NextAt: time.Now().UTC()}).Error; e != nil {
			return e
		}
	}
	return nil
}
func (r *Workbench) WebhookDeliveries(ctx context.Context, user, orgID, hookID uuid.UUID) ([]WebhookDelivery, error) {
	db := r.DB.WithContext(ctx)
	if _, e := orgAccess(db, user, orgID, true, false); e != nil {
		return nil, e
	}
	var hook OrganizationWebhook
	if e := db.First(&hook, "id=? AND organization_id=?", hookID, orgID).Error; e != nil {
		return nil, domain.NotFound()
	}
	items := []WebhookDelivery{}
	e := db.Where("webhook_id=?", hookID).Order("created_at DESC").Limit(50).Find(&items).Error
	return items, e
}
func (r *Workbench) RetryWebhook(ctx context.Context, user, orgID, deliveryID uuid.UUID) error {
	return r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if _, e := orgAccess(tx, user, orgID, true, true); e != nil {
			return e
		}
		var delivery WebhookDelivery
		if e := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&delivery, "id=? AND webhook_id IN(SELECT id FROM organization_webhooks WHERE organization_id=? AND enabled=true)", deliveryID, orgID).Error; e != nil {
			return domain.NotFound()
		}
		if delivery.Status == "pending" || delivery.Status == "delivered" {
			return domain.Invalid("仅失败或取消的事件可重试")
		}
		if e := tx.Model(&delivery).Updates(map[string]any{"status": "pending", "attempts": 0, "next_at": time.Now().UTC(), "lease_until": nil, "lease_token": nil}).Error; e != nil {
			return e
		}
		return orgAudit(tx, orgID, user, "integration.retried", delivery.ID.String())
	})
}
func (r *Workbench) ClaimWebhook(ctx context.Context) (WebhookDelivery, OrganizationWebhook, error) {
	var delivery WebhookDelivery
	var hook OrganizationWebhook
	e := r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		now := time.Now().UTC()
		if e := tx.Clauses(clause.Locking{Strength: "UPDATE", Options: "SKIP LOCKED"}).Where("status='pending' AND next_at<=? AND (lease_until IS NULL OR lease_until<?) AND webhook_id IN(SELECT id FROM organization_webhooks WHERE enabled=true)", now, now).Order("next_at,id").First(&delivery).Error; e != nil {
			return e
		}
		if e := tx.First(&hook, "id=? AND enabled=true", delivery.WebhookID).Error; e != nil {
			return e
		}
		until, token := now.Add(time.Minute), uuid.New()
		delivery.LeaseUntil = &until
		delivery.LeaseToken = &token
		return tx.Model(&delivery).Updates(map[string]any{"lease_until": until, "lease_token": token}).Error
	})
	return delivery, hook, e
}
func (r *Workbench) FinishWebhook(ctx context.Context, delivery WebhookDelivery, status int) error {
	now := time.Now().UTC()
	attempts := delivery.Attempts + 1
	patch := map[string]any{"attempts": attempts, "last_status": status, "lease_until": nil, "lease_token": nil}
	if status >= 200 && status < 300 {
		patch["status"] = "delivered"
		patch["delivered_at"] = now
	} else if attempts >= 8 {
		patch["status"] = "failed"
	} else {
		patch["next_at"] = now.Add(time.Duration(1<<min(attempts, 6)) * time.Minute)
	}
	return r.DB.WithContext(ctx).Model(&WebhookDelivery{}).Where("id=? AND status='pending' AND lease_token=?", delivery.ID, delivery.LeaseToken).Updates(patch).Error
}

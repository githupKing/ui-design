package model

import (
	"context"
	"crypto/subtle"
	"errors"
	"example.com/design-workbench/server/internal/domain"
	"example.com/design-workbench/server/internal/sso"
	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"strings"
	"time"
)

type SSOProvider struct {
	ID, OrganizationID   uuid.UUID
	Name, Kind           string
	Enabled, AllowJIT    bool
	ConfigCipher         []byte
	Revision             int64
	CreatedAt, UpdatedAt time.Time
}

func (SSOProvider) TableName() string { return "sso_providers" }

type SSOIdentity struct {
	ProviderID uuid.UUID `gorm:"primaryKey"`
	Subject    string    `gorm:"primaryKey"`
	UserID     uuid.UUID
	CreatedAt  time.Time
}

func (SSOIdentity) TableName() string { return "sso_identities" }

type SSOFlow struct {
	ID, ProviderID                        uuid.UUID
	Revision                              int64
	StateHash                             []byte
	ProofHash, Nonce, Verifier, RequestID string
	ExpiresAt, CreatedAt                  time.Time
	ConsumedAt                            *time.Time
}

func (SSOFlow) TableName() string { return "sso_flows" }

type SSOTicket struct {
	TokenHash            []byte `gorm:"primaryKey"`
	ProviderID, UserID   uuid.UUID
	ProofHash            string
	ExpiresAt, CreatedAt time.Time
}

func (SSOTicket) TableName() string { return "sso_tickets" }

type SSOAssertion struct {
	ProviderID  uuid.UUID `gorm:"primaryKey"`
	AssertionID string    `gorm:"primaryKey"`
	ExpiresAt   time.Time
}

func (SSOAssertion) TableName() string { return "sso_assertions" }

func (r *Workbench) SSOProviders(ctx context.Context, user, org uuid.UUID) ([]SSOProvider, error) {
	db := r.DB.WithContext(ctx)
	if _, e := orgAccess(db, user, org, true, false); e != nil {
		return nil, e
	}
	items := []SSOProvider{}
	e := db.Where("organization_id=?", org).Order("created_at,id").Find(&items).Error
	return items, e
}
func (r *Workbench) SSOProvider(ctx context.Context, id uuid.UUID) (SSOProvider, error) {
	var p SSOProvider
	e := r.DB.WithContext(ctx).First(&p, "id=? AND enabled=true", id).Error
	if errors.Is(e, gorm.ErrRecordNotFound) {
		e = domain.SSOLoginUnavailable()
	}
	return p, e
}
func (r *Workbench) SSOMetadataProvider(ctx context.Context, id uuid.UUID) (SSOProvider, error) {
	var p SSOProvider
	e := r.DB.WithContext(ctx).Where("id=? AND kind='saml' AND EXISTS(SELECT 1 FROM organizations o JOIN app_users u ON u.id=o.owner_id WHERE o.id=sso_providers.organization_id AND u.disabled_at IS NULL)", id).First(&p).Error
	if errors.Is(e, gorm.ErrRecordNotFound) {
		e = domain.SSOMetadataUnavailable()
	}
	return p, e
}
func (r *Workbench) SaveSSOProvider(ctx context.Context, user uuid.UUID, p SSOProvider) error {
	return r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		org, e := orgAccess(tx, user, p.OrganizationID, true, true)
		if e != nil {
			return e
		}
		if org.Role != "owner" {
			return domain.NotFound()
		}
		var old SSOProvider
		e = tx.First(&old, "id=?", p.ID).Error
		if e == nil {
			if old.OrganizationID != p.OrganizationID || old.Kind != p.Kind {
				return domain.Invalid("身份源类型不可变更，请新建身份源")
			}
			if p.Revision != old.Revision {
				return domain.Conflict(old.Revision)
			}
			p.Revision = old.Revision + 1
		} else if errors.Is(e, gorm.ErrRecordNotFound) {
			if p.Revision != 0 {
				return domain.Conflict(0)
			}
			var count int64
			if e = tx.Model(&SSOProvider{}).Where("organization_id=?", p.OrganizationID).Count(&count).Error; e != nil {
				return e
			}
			if count >= 10 {
				return domain.Invalid("组织最多配置 10 个身份源")
			}
			p.Revision = 1
		} else {
			return e
		}
		if e = tx.Clauses(clause.OnConflict{Columns: []clause.Column{{Name: "id"}}, DoUpdates: clause.Assignments(map[string]any{"name": p.Name, "enabled": p.Enabled, "allow_jit": p.AllowJIT, "config_cipher": p.ConfigCipher, "revision": p.Revision, "updated_at": time.Now().UTC()})}).Create(&p).Error; e != nil {
			return e
		}
		if !p.Enabled {
			if e = tx.Model(&AuthSession{}).Where("sso_provider_id=? AND revoked_at IS NULL", p.ID).Update("revoked_at", time.Now().UTC()).Error; e != nil {
				return e
			}
		}
		return orgAudit(tx, p.OrganizationID, user, "sso.configured", p.ID.String())
	})
}
func (r *Workbench) CreateSSOFlow(ctx context.Context, flow SSOFlow) error {
	return r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var p SSOProvider
		if e := tx.Clauses(clause.Locking{Strength: "SHARE"}).First(&p, "id=? AND enabled=true AND revision=?", flow.ProviderID, flow.Revision).Error; e != nil {
			if errors.Is(e, gorm.ErrRecordNotFound) {
				return domain.SSOLoginUnavailable()
			}
			return e
		}
		if e := tx.Where("expires_at < ?", time.Now().Add(-time.Hour)).Delete(&SSOFlow{}).Error; e != nil {
			return e
		}
		var count int64
		if e := tx.Model(&SSOFlow{}).Where("provider_id=? AND expires_at>? AND consumed_at IS NULL", flow.ProviderID, time.Now()).Count(&count).Error; e != nil {
			return e
		}
		if count >= 500 {
			return &domain.Error{Status: 429, Code: "SSO_BUSY", Message: "登录请求过多，请稍后重试"}
		}
		return tx.Create(&flow).Error
	})
}
func (r *Workbench) SSOFlow(ctx context.Context, provider uuid.UUID, state string) (SSOFlow, error) {
	var flow SSOFlow
	if len(state) != 43 {
		return flow, domain.AuthRequired()
	}
	e := r.DB.WithContext(ctx).First(&flow, "provider_id=? AND state_hash=? AND consumed_at IS NULL AND expires_at>?", provider, authHash(state), time.Now()).Error
	if errors.Is(e, gorm.ErrRecordNotFound) {
		e = domain.AuthRequired()
	}
	return flow, e
}

// A flow is consumed once, after protocol verification. Subject mappings never use email.
func (r *Workbench) CompleteSSO(ctx context.Context, flow SSOFlow, identity sso.Identity) (string, error) {
	ticket := ""
	e := r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var p SSOProvider
		if e := tx.First(&p, "id=?", flow.ProviderID).Error; e != nil {
			return domain.AuthRequired()
		}
		var org Organization
		if e := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&org, "id=?", p.OrganizationID).Error; e != nil {
			return e
		}
		if e := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&p, "id=? AND enabled=true AND revision=?", flow.ProviderID, flow.Revision).Error; e != nil {
			return domain.AuthRequired()
		}
		now := time.Now().UTC()
		result := tx.Model(&SSOFlow{}).Where("id=? AND consumed_at IS NULL AND expires_at>?", flow.ID, now).Update("consumed_at", now)
		if result.Error != nil {
			return result.Error
		}
		if result.RowsAffected != 1 {
			return domain.AuthRequired()
		}
		if identity.Subject == "" || len(identity.Subject) > 512 {
			return domain.AuthRequired()
		}
		if identity.AssertionID != "" {
			if e := tx.Where("expires_at<?", now).Delete(&SSOAssertion{}).Error; e != nil {
				return e
			}
			result := tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&SSOAssertion{ProviderID: p.ID, AssertionID: identity.AssertionID, ExpiresAt: identity.AssertionExpires})
			if result.Error != nil {
				return result.Error
			}
			if result.RowsAffected != 1 {
				return domain.AuthRequired()
			}
		}
		var link SSOIdentity
		e := tx.First(&link, "provider_id=? AND subject=?", p.ID, identity.Subject).Error
		if errors.Is(e, gorm.ErrRecordNotFound) {
			if !p.AllowJIT {
				return &domain.Error{Status: 403, Code: "SSO_NOT_ENROLLED", Message: "身份源未开启新成员加入，请联系组织管理员"}
			}
			var count int64
			if e = tx.Model(&OrganizationMember{}).Where("organization_id=?", org.ID).Count(&count).Error; e != nil {
				return e
			}
			if count >= 2000 {
				return domain.Invalid("组织成员数已达上限")
			}
			name := strings.TrimSpace(identity.Name)
			if name == "" {
				name = "企业成员"
			}
			if len([]rune(name)) > 80 {
				name = string([]rune(name)[:80])
			}
			u := User{ID: uuid.New(), Email: uuid.NewString() + "@sso.invalid", PasswordHash: "!sso-only", DisplayName: name}
			if e = tx.Create(&u).Error; e != nil {
				return e
			}
			link = SSOIdentity{ProviderID: p.ID, Subject: identity.Subject, UserID: u.ID}
			if e = tx.Create(&link).Error; e != nil {
				return e
			}
			if e = tx.Create(&OrganizationMember{OrganizationID: org.ID, UserID: u.ID, Role: "member", Status: "active"}).Error; e != nil {
				return e
			}
			if e = orgAudit(tx, org.ID, u.ID, "member.sso_joined", p.ID.String()); e != nil {
				return e
			}
		} else if e != nil {
			return e
		}
		if _, e = orgAccess(tx, link.UserID, org.ID, false, false); e != nil {
			return domain.AuthRequired()
		}
		ticket = sso.Random()
		if e = tx.Where("expires_at<?", now).Delete(&SSOTicket{}).Error; e != nil {
			return e
		}
		if e = tx.Create(&SSOTicket{TokenHash: authHash(ticket), ProviderID: p.ID, UserID: link.UserID, ProofHash: flow.ProofHash, ExpiresAt: now.Add(time.Minute)}).Error; e != nil {
			return e
		}
		return orgAudit(tx, org.ID, link.UserID, "sso.verified", p.ID.String())
	})
	return ticket, e
}
func (r *Workbench) ExchangeSSO(ctx context.Context, raw, proof string) (User, AuthSession, string, error) {
	var user User
	var session AuthSession
	refresh := ""
	if len(raw) != 43 || len(proof) != 43 {
		return user, session, refresh, domain.AuthRequired()
	}
	e := r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var ticket SSOTicket
		if e := tx.First(&ticket, "token_hash=? AND expires_at>?", authHash(raw), time.Now()).Error; e != nil {
			return domain.AuthRequired()
		}
		var provider SSOProvider
		if e := tx.First(&provider, "id=?", ticket.ProviderID).Error; e != nil {
			return domain.AuthRequired()
		}
		var org Organization
		if e := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&org, "id=?", provider.OrganizationID).Error; e != nil {
			return domain.AuthRequired()
		}
		if e := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&ticket, "token_hash=? AND expires_at>?", authHash(raw), time.Now()).Error; e != nil {
			return domain.AuthRequired()
		}
		if subtle.ConstantTimeCompare([]byte(ticket.ProofHash), []byte(sso.Challenge(proof))) != 1 {
			return domain.AuthRequired()
		}
		var p SSOProvider
		if e := tx.First(&p, "id=? AND enabled=true", ticket.ProviderID).Error; e != nil {
			return domain.AuthRequired()
		}
		var e error
		if _, e = orgAccess(tx, ticket.UserID, p.OrganizationID, false, false); e != nil {
			return domain.AuthRequired()
		}
		user, e = activeUser(tx, ticket.UserID)
		if e != nil {
			return e
		}
		nested := &Workbench{DB: tx}
		session, refresh, e = nested.NewSession(ctx, user.ID, user.PasswordHash)
		if e != nil {
			return e
		}
		session.SSOProviderID = &p.ID
		if e = tx.Model(&AuthSession{}).Where("id=?", session.ID).Update("sso_provider_id", p.ID).Error; e != nil {
			return e
		}
		return tx.Delete(&ticket).Error
	})
	return user, session, refresh, e
}
func SSOStateHash(raw string) []byte { return authHash(raw) }

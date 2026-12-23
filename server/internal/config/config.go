package config

import (
	"errors"
	"example.com/design-workbench/server/internal/payments"
	"example.com/design-workbench/server/internal/sms"
	"github.com/google/uuid"
	"github.com/zeromicro/go-zero/rest"
	"net/url"
	"strings"
)

type AdminConfig struct {
	Enabled     bool   `json:",default=false"`
	RBACBaseURL string `json:",optional"`
}

type MailConfig struct {
	Mode             string `json:",default=disabled"`
	PreviewDirectory string `json:",optional"`
}

func (m MailConfig) DeliveryMode() string {
	if m.Mode == "" {
		return "disabled"
	}
	return m.Mode
}

type Config struct {
	Enterprise struct {
		TestIntegrationOrigins string `json:",optional"`
		TestIdentityOrigins    string `json:",optional"`
	} `json:",optional"`
	Admin                    AdminConfig     `json:",optional"`
	TestSubscriptionsEnabled bool            `json:",default=false"`
	BillingAdminUsers        string          `json:",optional"`
	SMS                      sms.Config      `json:",optional"`
	Alipay                   payments.Config `json:",optional"`
	Mail                     MailConfig      `json:",optional"`
	rest.RestConf
	Auth struct {
		AccessSecret string
		AccessExpire int64
	}
	Postgres struct {
		DataSource   string
		MaxOpenConns int `json:",default=20"`
		MaxIdleConns int `json:",default=5"`
	}
	Storage struct {
		Enabled          bool `json:",default=true"`
		Endpoint         string
		PublicEndpoint   string `json:",optional"`
		Region           string
		Bucket           string
		AccessKey        string
		SecretKey        string
		Secure           bool
		UploadTTLSeconds int64
		MaxImageBytes    int64
		MaxImagePixels   int64
	}
	Scene struct {
		MaxBytes int
		MaxNodes int
		MaxDepth int
	}
	PublicBaseURL       string
	RegistrationEnabled bool
}

func (c Config) Check() error {
	if c.Admin.Enabled {
		u, err := url.Parse(c.Admin.RBACBaseURL)
		if err != nil || u.Host == "" || (u.Scheme != "http" && u.Scheme != "https") || u.User != nil || u.RawQuery != "" || u.Fragment != "" {
			return errors.New("admin RBAC URL must be an explicit HTTP(S) service URL")
		}
	}
	if _, err := c.BillingAdminIDs(); err != nil {
		return err
	}
	if mode := c.Mail.DeliveryMode(); mode != "disabled" && mode != "preview" {
		return errors.New("mail delivery supports disabled or preview; external SMTP is not configured")
	}
	if c.Mail.DeliveryMode() == "preview" && c.Mail.PreviewDirectory == "" {
		return errors.New("mail preview directory is required")
	}
	if len(c.Auth.AccessSecret) < 32 {
		return errors.New("DESIGN_JWT_SECRET must contain at least 32 characters")
	}
	if c.Auth.AccessExpire <= 0 {
		return errors.New("access token lifetime must be positive")
	}
	if c.Postgres.DataSource == "" {
		return errors.New("DESIGN_POSTGRES_DSN is required")
	}
	if c.Storage.Enabled && (c.Storage.Endpoint == "" || c.Storage.Bucket == "" || c.Storage.AccessKey == "" || c.Storage.SecretKey == "" || c.Storage.MaxImageBytes <= 0 || c.Storage.MaxImagePixels <= 0 || c.Storage.UploadTTLSeconds <= 0 || c.Storage.UploadTTLSeconds > 300) {
		return errors.New("S3 configuration is incomplete")
	}
	if c.Scene.MaxBytes <= 0 || c.Scene.MaxNodes <= 0 || c.Scene.MaxDepth <= 0 {
		return errors.New("scene limits must be positive")
	}
	return nil
}

func (c Config) BillingAdminIDs() (map[uuid.UUID]bool, error) {
	ids := map[uuid.UUID]bool{}
	if strings.TrimSpace(c.BillingAdminUsers) == "" {
		return ids, nil
	}
	parts := strings.Split(c.BillingAdminUsers, ",")
	if len(parts) > 20 {
		return nil, errors.New("at most 20 billing operators are allowed")
	}
	for _, v := range parts {
		id, err := uuid.Parse(strings.TrimSpace(v))
		if err != nil || id == uuid.Nil {
			return nil, errors.New("billing operators must be explicit account UUIDs")
		}
		ids[id] = true
	}
	return ids, nil
}

package svc

import (
	"context"
	"example.com/design-workbench/server/internal/config"
	"example.com/design-workbench/server/internal/domain"
	"example.com/design-workbench/server/internal/mailpreview"
	"example.com/design-workbench/server/internal/middleware"
	"example.com/design-workbench/server/internal/model"
	"example.com/design-workbench/server/internal/payments"
	"example.com/design-workbench/server/internal/realtimebus"
	"example.com/design-workbench/server/internal/sms"
	"example.com/design-workbench/server/internal/sso"
	"github.com/zeromicro/go-zero/rest"
	"time"
)

type ServiceContext struct {
	SSO            *sso.Client
	Integrations   *sso.Client
	closeWebhooks  func()
	SMS            sms.Sender
	Alipay         *payments.Client
	closeMail      func()
	closeBilling   func()
	Presence       *domain.PresenceHub
	ClientErrors   *domain.ClientErrorMonitor
	Realtime       *domain.RealtimeHub
	RealtimeBus    *realtimebus.Bus
	Config         config.Config
	Postgres       *model.Postgres
	Workbench      *model.Workbench
	AuthLimit      *domain.RateLimiter
	AuthSlots      chan struct{}
	ImageSlots     chan struct{}
	Storage        domain.ObjectStorage
	SceneValidator *domain.SceneValidator
	ShareAuth      rest.Middleware
	MediaAuth      rest.Middleware
	OwnerAuth      rest.Middleware
	AdminAuth      rest.Middleware
	AuthRateLimit  rest.Middleware
}

func NewServiceContext(c config.Config) (*ServiceContext, error) {
	if err := c.Check(); err != nil {
		return nil, err
	}
	postgres, err := model.OpenPostgres(c.Postgres.DataSource, c.Postgres.MaxOpenConns, c.Postgres.MaxIdleConns)
	if err != nil {
		return nil, err
	}
	var storage domain.ObjectStorage
	if c.Storage.Enabled {
		storage, err = model.OpenS3(c.Storage.Endpoint, c.Storage.Region, c.Storage.Bucket, c.Storage.AccessKey, c.Storage.SecretKey, c.Storage.Secure, c.Storage.PublicEndpoint)
		if err != nil {
			postgres.Close()
			return nil, err
		}
	}
	validator, err := domain.NewSceneValidator(c.Scene.MaxBytes, c.Scene.MaxNodes, c.Scene.MaxDepth)
	if err != nil {
		postgres.Close()
		return nil, err
	}
	admins, _ := c.BillingAdminIDs()
	workbench := &model.Workbench{DB: postgres.DB, MailEnabled: c.Mail.DeliveryMode() == "preview", BillingAdmins: admins}
	if workbench.MailEnabled {
		if err := mailpreview.Init(c.Mail.PreviewDirectory); err != nil {
			postgres.Close()
			return nil, err
		}
	}
	alipay, err := payments.New(c.Alipay)
	if err != nil {
		postgres.Close()
		return nil, err
	}
	smsSender, err := sms.New(c.SMS)
	if err != nil {
		postgres.Close()
		return nil, err
	}
	ssoClient, err := sso.New(c.PublicBaseURL, c.Auth.AccessSecret, c.Enterprise.TestIdentityOrigins)
	if err != nil {
		postgres.Close()
		return nil, err
	}
	integrationClient, err := sso.New(c.PublicBaseURL, c.Auth.AccessSecret, c.Enterprise.TestIntegrationOrigins)
	if err != nil {
		postgres.Close()
		return nil, err
	}
	service := &ServiceContext{Integrations: integrationClient, SSO: ssoClient, SMS: smsSender, Alipay: alipay, Presence: domain.NewPresenceHub(), Realtime: domain.NewRealtimeHub(), ClientErrors: domain.NewClientErrorMonitor(), Config: c, Postgres: postgres, Workbench: workbench, AuthLimit: domain.NewRateLimiter(), AuthSlots: make(chan struct{}, 4), ImageSlots: make(chan struct{}, 2), Storage: storage, SceneValidator: validator,
		OwnerAuth:     middleware.NewOwnerAuthMiddleware(c.Auth.AccessSecret, workbench.CheckSession).Handle,
		AdminAuth:     middleware.NewAdminAuthMiddleware(c.Admin, workbench.RecordBillingIdentity).Handle,
		AuthRateLimit: middleware.NewAuthRateLimitMiddleware().Handle,
		ShareAuth:     middleware.NewShareAuthMiddleware().Handle, MediaAuth: middleware.NewMediaAuthMiddleware(c.Auth.AccessSecret).WithSessionCheck(workbench.CheckSession).Handle}
	service.startMail()
	service.startBilling()
	service.startWebhooks()
	return service, nil
}
func (s *ServiceContext) Ready(ctx context.Context) (map[string]string, bool) {
	ctx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()
	result := map[string]string{"postgres": "ready", "storage": "ready"}
	if err := s.Postgres.Ready(ctx); err != nil {
		result["postgres"] = "unavailable"
	}
	if s.Storage == nil {
		result["storage"] = "disabled"
	} else if err := s.Storage.Ready(ctx); err != nil {
		result["storage"] = "unavailable"
	}
	return result, result["postgres"] == "ready" && result["storage"] != "unavailable"
}
func (s *ServiceContext) Close() error {
	if s.closeWebhooks != nil {
		s.closeWebhooks()
	}
	if s.closeBilling != nil {
		s.closeBilling()
	}
	if s.closeMail != nil {
		s.closeMail()
	}
	return s.Postgres.Close()
}

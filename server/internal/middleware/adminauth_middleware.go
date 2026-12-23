package middleware

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"regexp"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"example.com/design-workbench/server/internal/config"
	"example.com/design-workbench/server/internal/domain"
	"github.com/zeromicro/go-zero/rest/httpx"
)

type AdminActorRecorder func(context.Context, domain.BillingIdentity) error
type AdminAuthMiddleware struct {
	config config.AdminConfig
	client *http.Client
	record AdminActorRecorder
}

func NewAdminAuthMiddleware(c config.AdminConfig, record AdminActorRecorder) *AdminAuthMiddleware {
	return &AdminAuthMiddleware{config: c, record: record, client: &http.Client{Timeout: 5 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}}
}

func validAdminActorID(id string) bool {
	if id == "" || !utf8.ValidString(id) || utf8.RuneCountInString(id) > 80 || strings.TrimSpace(id) != id {
		return false
	}
	for _, r := range id {
		if unicode.IsControl(r) {
			return false
		}
	}
	return true
}

var orderAdminPath = regexp.MustCompile(`^/api/v1/admin/orders/[a-fA-F0-9-]{36}$`)
var resolveAdminPath = regexp.MustCompile(`^/api/v1/admin/orders/[a-fA-F0-9-]{36}/resolve$`)
var refundAdminPath = regexp.MustCompile(`^/api/v1/admin/orders/[a-fA-F0-9-]{36}/refunds/[a-fA-F0-9-]{36}/decision$`)
var retryAdminPath = regexp.MustCompile(`^/api/v1/admin/orders/[a-fA-F0-9-]{36}/jobs/[a-fA-F0-9-]{36}/retry$`)
var reviewCommunityPath = regexp.MustCompile(`^/api/v1/admin/community/[a-fA-F0-9-]{36}/review$`)
var readPluginPath = regexp.MustCompile(`^/api/v1/admin/plugins/[a-fA-F0-9-]{36}$`)
var reviewPluginPath = regexp.MustCompile(`^/api/v1/admin/plugins/[a-fA-F0-9-]{36}/review$`)

func adminPermission(method, path string) (string, bool) {
	if method == http.MethodGet {
		if path == "/api/v1/admin/access" {
			return "", true
		}
		if path == "/api/v1/admin/orders" || orderAdminPath.MatchString(path) {
			return "orders:read", true
		}
		if path == "/api/v1/admin/community" {
			return "community:read", true
		}
		if path == "/api/v1/admin/plugins" || readPluginPath.MatchString(path) {
			return "plugins:read", true
		}
		if path == "/api/v1/admin/client-errors" {
			return "errors:read", true
		}
	}
	if method == http.MethodPost {
		if resolveAdminPath.MatchString(path) {
			return "orders:resolve", true
		}
		if refundAdminPath.MatchString(path) {
			return "refunds:review", true
		}
		if retryAdminPath.MatchString(path) {
			return "orders:retry", true
		}
		if reviewCommunityPath.MatchString(path) {
			return "community:review", true
		}
		if reviewPluginPath.MatchString(path) {
			return "plugins:review", true
		}
	}
	return "", false
}
func (m *AdminAuthMiddleware) Handle(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		fail := func(status int, message string) {
			httpx.ErrorCtx(r.Context(), w, &domain.Error{Status: status, Code: "ADMIN_ACCESS_REJECTED", Message: message})
		}
		if !m.config.Enabled {
			fail(503, "公共管理平台尚未接入")
			return
		}
		permission, known := adminPermission(r.Method, r.URL.Path)
		if !known {
			fail(403, "管理接口不在授权范围内")
			return
		}
		authorization := r.Header.Get("Authorization")
		if len(r.Header.Values("Authorization")) != 1 || !strings.HasPrefix(authorization, "Bearer ") || len(authorization) < 8 || len(authorization) > 16384 {
			fail(401, "请登录公共管理平台")
			return
		}
		request, err := http.NewRequestWithContext(r.Context(), http.MethodGet, strings.TrimRight(m.config.RBACBaseURL, "/")+"/admin/me/access", nil)
		if err != nil {
			fail(503, "权限服务暂不可用")
			return
		}
		request.Header.Set("Authorization", authorization)
		response, err := m.client.Do(request)
		if err != nil {
			fail(503, "权限服务暂不可用")
			return
		}
		defer response.Body.Close()
		if response.StatusCode == 401 || response.StatusCode == 403 {
			fail(response.StatusCode, "后台会话已失效或无权访问")
			return
		}
		if response.StatusCode != 200 {
			fail(503, "权限服务暂不可用")
			return
		}
		var envelope struct {
			Code int                `json:"code"`
			Data domain.AdminAccess `json:"data"`
		}
		if err = json.NewDecoder(io.LimitReader(response.Body, 1<<20)).Decode(&envelope); err != nil || envelope.Code != 0 {
			fail(503, "权限服务返回无效结果")
			return
		}
		access := envelope.Data
		if !validAdminActorID(access.User.ID) || access.User.ApplicationID != domain.AdminApplicationID || access.User.Portal != "platform" || access.User.TenantID != "" || access.AccessVersion < 1 || strings.TrimSpace(access.User.Name) == "" {
			fail(403, "此后台账号不能访问界舟设计管理")
			return
		}
		if permission != "" && !access.Allows(permission) {
			fail(403, "当前后台账号没有此操作权限")
			return
		}
		identity := domain.NewBillingIdentity(access)
		if r.Method != http.MethodGet {
			if m.record == nil {
				fail(503, "操作审计尚未就绪")
				return
			}
			if err = m.record(r.Context(), identity); err != nil {
				httpx.ErrorCtx(r.Context(), w, err)
				return
			}
		}
		ctx := domain.WithBillingIdentity(r.Context(), identity)
		ctx = context.WithValue(ctx, ownerIDKey{}, identity.ID.String())
		w.Header().Set("Cache-Control", "no-store")
		next(w, r.WithContext(ctx))
	}
}

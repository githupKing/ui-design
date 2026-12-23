package middleware

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"example.com/design-workbench/server/internal/config"
	"example.com/design-workbench/server/internal/domain"
	"example.com/design-workbench/server/internal/transport"
	"github.com/zeromicro/go-zero/rest/httpx"
)

// The actual RBAC ID is opaque and may have an application/admin prefix.
func adminAccessFixture() domain.AdminAccess {
	return domain.AdminAccess{User: domain.AdminAccessUser{ID: "shared-app-platform-admin-root.operator", ApplicationID: domain.AdminApplicationID, Name: "运营管理员", Portal: "platform"}, PermissionCodes: []string{"orders:read"}, AccessVersion: 1}
}

func TestAdminAuthIsolatesApplicationsAndActions(t *testing.T) {
	httpx.SetErrorHandlerCtx(transport.ErrorHandler)
	const order = "/api/v1/admin/orders/5a99dc21-c80d-4c3a-a78b-0607d45471bc"
	for _, tt := range []struct {
		name, method, path, token string
		status, want              int
		edit                      func(*domain.AdminAccess)
		recordErr                 bool
	}{
		{name: "read", method: "GET", path: "/api/v1/admin/orders", token: "valid", want: 200},
		{name: "access snapshot", method: "GET", path: "/api/v1/admin/access", token: "valid", want: 200},
		{name: "missing login", method: "GET", path: order, want: 401},
		{name: "customer token", method: "GET", path: order, token: "customer", status: 401, want: 401},
		{name: "foreign application", method: "GET", path: order, token: "valid", edit: func(a *domain.AdminAccess) { a.User.ApplicationID = "huanxin"; a.SuperAdmin = true }, want: 403},
		{name: "tenant cannot administer", method: "GET", path: order, token: "valid", edit: func(a *domain.AdminAccess) {
			a.User.Portal = "tenant"
			a.User.TenantID = "tenant-a"
			a.SuperAdmin = true
		}, want: 403},
		{name: "no read permission", method: "GET", path: order, token: "valid", edit: func(a *domain.AdminAccess) { a.PermissionCodes = nil }, want: 403},
		{name: "read cannot resolve", method: "POST", path: order + "/resolve", token: "valid", want: 403},
		{name: "resolve", method: "POST", path: order + "/resolve", token: "valid", edit: func(a *domain.AdminAccess) { a.PermissionCodes = []string{"orders:resolve"} }, want: 200},
		{name: "resolve cannot approve", method: "POST", path: order + "/refunds/5a99dc21-c80d-4c3a-a78b-0607d45471bc/decision", token: "valid", edit: func(a *domain.AdminAccess) { a.PermissionCodes = []string{"orders:resolve"} }, want: 403},
		{name: "audit failure prevents mutation", method: "POST", path: order + "/resolve", token: "valid", edit: func(a *domain.AdminAccess) { a.SuperAdmin = true }, recordErr: true, want: 500},
		{name: "provider unavailable", method: "GET", path: order, token: "valid", status: 503, want: 503},
		{name: "redirect is not followed", method: "GET", path: order, token: "valid", status: 302, want: 503},
		{name: "unknown route closed even for superadmin", method: "POST", path: "/api/v1/admin/anything", token: "valid", edit: func(a *domain.AdminAccess) { a.SuperAdmin = true }, want: 403},
	} {
		t.Run(tt.name, func(t *testing.T) {
			access := adminAccessFixture()
			if tt.edit != nil {
				tt.edit(&access)
			}
			upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if r.URL.Path != "/rbac/v1/admin/me/access" || r.Header.Get("Authorization") != "Bearer "+tt.token {
					t.Error("wrong access-verification request")
				}
				if tt.status != 0 {
					w.WriteHeader(tt.status)
					return
				}
				json.NewEncoder(w).Encode(map[string]any{"code": 0, "data": access})
			}))
			defer upstream.Close()
			recorded := false
			m := NewAdminAuthMiddleware(config.AdminConfig{Enabled: true, RBACBaseURL: upstream.URL + "/rbac/v1"}, func(_ context.Context, i domain.BillingIdentity) error {
				recorded = true
				if i.Access.User.ID != access.User.ID {
					t.Error("audit actor changed")
				}
				if tt.recordErr {
					return errors.New("audit failed")
				}
				return nil
			})
			called := false
			req := httptest.NewRequest(tt.method, tt.path, nil)
			if tt.token != "" {
				req.Header.Set("Authorization", "Bearer "+tt.token)
			}
			rec := httptest.NewRecorder()
			m.Handle(func(w http.ResponseWriter, r *http.Request) {
				called = true
				i, ok := domain.BillingIdentityFrom(r.Context())
				if !ok || OwnerID(r.Context()) != i.ID.String() {
					t.Error("missing verified actor")
				}
				w.WriteHeader(200)
			})(rec, req)
			if rec.Code != tt.want || called != (tt.want == 200) {
				t.Fatalf("status %d, called %v, want %d", rec.Code, called, tt.want)
			}
			if recorded != (tt.method == "POST" && (tt.want == 200 || tt.recordErr)) {
				t.Error("audit recorded a read or rejected action")
			}
		})
	}
}

func TestAdminAuthRechecksRevocationOnEveryRequest(t *testing.T) {
	httpx.SetErrorHandlerCtx(transport.ErrorHandler)
	calls := 0
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		if calls > 1 {
			w.WriteHeader(401)
			return
		}
		json.NewEncoder(w).Encode(map[string]any{"code": 0, "data": adminAccessFixture()})
	}))
	defer upstream.Close()
	handler := NewAdminAuthMiddleware(config.AdminConfig{Enabled: true, RBACBaseURL: upstream.URL}, nil).Handle(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(200) })
	for _, want := range []int{200, 401} {
		req := httptest.NewRequest("GET", "/api/v1/admin/orders", nil)
		req.Header.Set("Authorization", "Bearer test-session")
		rec := httptest.NewRecorder()
		handler(rec, req)
		if rec.Code != want {
			t.Fatalf("after access change got %d want %d", rec.Code, want)
		}
	}
	if calls != 2 {
		t.Fatal("stale cached authorization")
	}
}

func TestPublicationReviewPermissions(t *testing.T) {
	const root = "/api/v1/admin/"
	const id = "29475e5c-4391-4066-9ee2-9a1bd67dcee6"
	for _, kind := range []string{"community", "plugins"} {
		for _, tc := range []struct{ method, path, want string }{
			{"GET", kind, kind + ":read"},
			{"POST", kind + "/" + id + "/review", kind + ":review"},
			{"GET", kind + "/" + id + "/review", ""},
			{"POST", kind, ""},
			{"POST", kind + "/" + id + "/review/other", ""},
		} {
			got, ok := adminPermission(tc.method, root+tc.path)
			if ok != (tc.want != "") || got != tc.want {
				t.Errorf("%s %s granted %q", tc.method, tc.path, got)
			}
		}
	}
	if got, ok := adminPermission("GET", root+"plugins/"+id); !ok || got != "plugins:read" {
		t.Fatal("missing review source permission")
	}
}

package middleware

import (
	"example.com/design-workbench/server/internal/transport"
	"github.com/zeromicro/go-zero/rest/httpx"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestUnfinishedPermissionsFailClosed(t *testing.T) {
	httpx.SetErrorHandlerCtx(transport.ErrorHandler)
	for _, test := range []struct {
		name, header string
		status       int
		middleware   func(http.HandlerFunc) http.HandlerFunc
	}{
		{"missing share", "", 404, NewShareAuthMiddleware().Handle},
		{"malformed share", "X-Share-Token", 404, NewShareAuthMiddleware().Handle},
		{"missing media", "", 401, NewMediaAuthMiddleware().Handle},
		{"forged media credential", "Authorization", 401, NewMediaAuthMiddleware().Handle},
		{"unimplemented share media", "X-Share-Token", 404, NewMediaAuthMiddleware().Handle},
	} {
		t.Run(test.name, func(t *testing.T) {
			called := false
			next := test.middleware(func(http.ResponseWriter, *http.Request) { called = true })
			request := httptest.NewRequest("GET", "/", nil)
			if test.header != "" {
				request.Header.Set(test.header, "example")
			}
			response := httptest.NewRecorder()
			next(response, request)
			if called || response.Code != test.status {
				t.Fatalf("called=%v status=%d", called, response.Code)
			}
		})
	}
}

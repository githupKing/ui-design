package middleware

import (
	"example.com/design-workbench/server/internal/transport"
	"github.com/golang-jwt/jwt/v4"
	"github.com/zeromicro/go-zero/rest/httpx"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestOwnerAuthValidatesSignatureExpiryAndIdentity(t *testing.T) {
	httpx.SetErrorHandlerCtx(transport.ErrorHandler)
	secret := "test-secret-only-at-least-thirty-two-characters"
	for _, item := range []struct {
		name   string
		claims jwt.MapClaims
		key    string
		valid  bool
	}{
		{"valid", jwt.MapClaims{"uid": "owner", "exp": time.Now().Add(time.Hour).Unix()}, secret, true},
		{"forged", jwt.MapClaims{"uid": "owner", "exp": time.Now().Add(time.Hour).Unix()}, "different-key", false},
		{"expired", jwt.MapClaims{"uid": "owner", "exp": time.Now().Add(-time.Hour).Unix()}, secret, false},
		{"missing expiry", jwt.MapClaims{"uid": "owner"}, secret, false},
		{"zero expiry", jwt.MapClaims{"uid": "owner", "exp": 0}, secret, false},
		{"missing uid", jwt.MapClaims{"exp": time.Now().Add(time.Hour).Unix()}, secret, false},
	} {
		t.Run(item.name, func(t *testing.T) {
			signed, err := jwt.NewWithClaims(jwt.SigningMethodHS256, item.claims).SignedString([]byte(item.key))
			if err != nil {
				t.Fatal(err)
			}
			request := httptest.NewRequest("GET", "/", nil)
			request.Header.Set("Authorization", "Bearer "+signed)
			response := httptest.NewRecorder()
			called := false
			NewOwnerAuthMiddleware(secret).Handle(func(w http.ResponseWriter, r *http.Request) {
				called = OwnerID(r.Context()) == "owner"
				w.WriteHeader(200)
			})(response, request)
			if called != item.valid {
				t.Fatalf("authorized=%v expected=%v", called, item.valid)
			}
			if !item.valid && response.Code != 401 {
				t.Fatalf("invalid token status=%d", response.Code)
			}
		})
	}
}

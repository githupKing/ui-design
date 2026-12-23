package middleware

import (
	"context"
	"encoding/json"
	"example.com/design-workbench/server/internal/domain"
	"github.com/golang-jwt/jwt/v4"
	"github.com/zeromicro/go-zero/rest/httpx"
	"github.com/zeromicro/go-zero/rest/token"
	"net/http"
	"time"
)

type ownerIDKey struct{}
type sessionIDKey struct{}
type SessionChecker func(context.Context, string, string) error
type OwnerAuthMiddleware struct {
	secret string
	parser *token.TokenParser
	check  SessionChecker
}

func NewOwnerAuthMiddleware(secret string, check ...SessionChecker) *OwnerAuthMiddleware {
	m := &OwnerAuthMiddleware{secret: secret, parser: token.NewTokenParser()}
	if len(check) > 0 {
		m.check = check[0]
	}
	return m
}
func SessionID(ctx context.Context) string { id, _ := ctx.Value(sessionIDKey{}).(string); return id }
func OwnerID(ctx context.Context) string   { id, _ := ctx.Value(ownerIDKey{}).(string); return id }
func (m *OwnerAuthMiddleware) Handle(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		parsed, err := m.parser.ParseToken(r, m.secret, "")
		if err != nil || !parsed.Valid || parsed.Method != jwt.SigningMethodHS256 {
			httpx.ErrorCtx(r.Context(), w, domain.AuthRequired())
			return
		}
		claims, ok := parsed.Claims.(jwt.MapClaims)
		if !ok {
			httpx.ErrorCtx(r.Context(), w, domain.AuthRequired())
			return
		}
		uid, ok := claims["uid"].(string)
		expiry, hasExpiry := claims["exp"].(json.Number)
		expiresAt, expiryError := expiry.Int64()
		if !ok || uid == "" || !hasExpiry || expiryError != nil || expiresAt <= time.Now().Unix() {
			httpx.ErrorCtx(r.Context(), w, domain.AuthRequired())
			return
		}
		sid, _ := claims["sid"].(string)
		if m.check != nil {
			if err := m.check(r.Context(), uid, sid); err != nil {
				httpx.ErrorCtx(r.Context(), w, err)
				return
			}
		}
		ctx := context.WithValue(r.Context(), ownerIDKey{}, uid)
		ctx = context.WithValue(ctx, sessionIDKey{}, sid)
		next(w, r.WithContext(ctx))
	}
}

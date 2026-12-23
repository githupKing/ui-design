package middleware

import (
	"example.com/design-workbench/server/internal/domain"
	"github.com/zeromicro/go-zero/rest/httpx"
	"net"
	"net/http"
	"time"
)

// This middleware validates credential shape. Each logic/model read checks live authorization.
type ShareAuthMiddleware struct{ limit *domain.RateLimiter }

func NewShareAuthMiddleware() *ShareAuthMiddleware {
	return &ShareAuthMiddleware{limit: domain.NewRateLimiter()}
}
func (m *ShareAuthMiddleware) Handle(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		hash, ok := domain.ShareTokenHash(r.Header.Get("X-Share-Token"))
		if !ok || r.Header.Get("Authorization") != "" {
			httpx.ErrorCtx(r.Context(), w, domain.ShareUnavailable())
			return
		}
		ip, _, _ := net.SplitHostPort(r.RemoteAddr)
		if parsed := net.ParseIP(ip); parsed != nil && parsed.IsLoopback() {
			if forwarded := net.ParseIP(r.Header.Get("X-Real-IP")); forwarded != nil {
				ip = forwarded.String()
			}
		}
		if !m.limit.Allow(ip, 600, time.Minute) {
			w.Header().Set("Retry-After", "60")
			httpx.ErrorCtx(r.Context(), w, &domain.Error{Status: 429, Code: "RATE_LIMITED", Message: "访问频繁，请稍后再试"})
			return
		}
		next(w, r.WithContext(domain.WithShareHash(r.Context(), hash)))
	}
}

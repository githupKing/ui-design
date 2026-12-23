// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2

package middleware

import (
	"example.com/design-workbench/server/internal/domain"
	"github.com/zeromicro/go-zero/rest/httpx"
	"net"
	"net/http"
	"time"
)

type AuthRateLimitMiddleware struct {
	limiter *domain.RateLimiter
}

func NewAuthRateLimitMiddleware() *AuthRateLimitMiddleware {
	return &AuthRateLimitMiddleware{limiter: domain.NewRateLimiter()}
}

func (m *AuthRateLimitMiddleware) Handle(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		ip, _, _ := net.SplitHostPort(r.RemoteAddr)
		if parsed := net.ParseIP(ip); parsed != nil && parsed.IsLoopback() {
			if real := net.ParseIP(r.Header.Get("X-Real-IP")); real != nil {
				ip = real.String()
			}
		}
		if !m.limiter.Allow(ip, 30, time.Minute) {
			w.Header().Set("Retry-After", "60")
			httpx.ErrorCtx(r.Context(), w, &domain.Error{Status: 429, Code: "RATE_LIMITED", Message: "请求过于频繁，请稍后重试"})
			return
		}
		next(w, r)
	}
}

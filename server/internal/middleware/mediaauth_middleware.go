package middleware

import (
	"example.com/design-workbench/server/internal/domain"
	"github.com/zeromicro/go-zero/rest/httpx"
	"net/http"
)

type MediaAuthMiddleware struct {
	owner *OwnerAuthMiddleware
	share *ShareAuthMiddleware
}

func NewMediaAuthMiddleware(secret ...string) *MediaAuthMiddleware {
	key := ""
	if len(secret) > 0 {
		key = secret[0]
	}
	return &MediaAuthMiddleware{owner: NewOwnerAuthMiddleware(key), share: NewShareAuthMiddleware()}
}
func (m *MediaAuthMiddleware) WithSessionCheck(check SessionChecker) *MediaAuthMiddleware {
	m.owner.check = check
	return m
}
func (m *MediaAuthMiddleware) Handle(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") == "" && r.Header.Get("X-Share-Token") == "" {
			httpx.ErrorCtx(r.Context(), w, domain.AuthRequired())
			return
		}
		if r.Header.Get("Authorization") != "" && r.Header.Get("X-Share-Token") != "" {
			httpx.ErrorCtx(r.Context(), w, domain.ShareUnavailable())
			return
		}
		if r.Header.Get("Authorization") != "" {
			m.owner.Handle(next)(w, r)
			return
		}
		m.share.Handle(next)(w, r)
	}
}

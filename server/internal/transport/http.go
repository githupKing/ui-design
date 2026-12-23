package transport

import (
	"context"
	"errors"
	"example.com/design-workbench/server/internal/domain"
	"github.com/google/uuid"
	"github.com/zeromicro/go-zero/rest"
	"github.com/zeromicro/go-zero/rest/httpx"
	"net"
	"net/http"
)

type requestIDKey struct{}
type ErrorBody struct {
	Code      string `json:"code"`
	Message   string `json:"message"`
	RequestID string `json:"requestId"`
	Details   any    `json:"details,omitempty"`
}

func requestContext(w http.ResponseWriter, r *http.Request) context.Context {
	if id, ok := r.Context().Value(requestIDKey{}).(string); ok && id != "" {
		return r.Context()
	}
	id := uuid.NewString()
	w.Header().Set("X-Request-Id", id)
	w.Header().Set("Cache-Control", "no-store")
	return context.WithValue(r.Context(), requestIDKey{}, id)
}
func Metadata(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		ip, _, _ := net.SplitHostPort(r.RemoteAddr)
		if parsed := net.ParseIP(ip); parsed != nil && parsed.IsLoopback() {
			if real := net.ParseIP(r.Header.Get("X-Real-IP")); real != nil {
				ip = real.String()
			}
		}
		next(w, r.WithContext(domain.WithClientIP(requestContext(w, r), ip)))
	}
}
func ErrorHandler(ctx context.Context, err error) (int, any) {
	id, _ := ctx.Value(requestIDKey{}).(string)
	if id == "" {
		id = uuid.NewString()
	}
	var domainErr *domain.Error
	if errors.As(err, &domainErr) {
		return domainErr.Status, ErrorBody{domainErr.Code, domainErr.Message, id, domainErr.Details}
	}
	return http.StatusInternalServerError, ErrorBody{Code: "INTERNAL_ERROR", Message: "服务暂时不可用", RequestID: id}
}
func ValidationError(_ error) error { return domain.InvalidRequest() }
func Options() []rest.RunOption {
	return []rest.RunOption{
		rest.WithUnauthorizedCallback(func(w http.ResponseWriter, r *http.Request, _ error) {
			httpx.ErrorCtx(requestContext(w, r), w, domain.AuthRequired())
		}),
		rest.WithNotFoundHandler(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			httpx.ErrorCtx(requestContext(w, r), w, &domain.Error{Status: 404, Code: "NOT_FOUND", Message: "接口不存在"})
		})),
		rest.WithNotAllowedHandler(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			httpx.ErrorCtx(requestContext(w, r), w, &domain.Error{Status: 405, Code: "METHOD_NOT_ALLOWED", Message: "请求方法不支持"})
		})),
	}
}

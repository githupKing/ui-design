// Code scaffolded by goctl. Transport-only customization.
package sso

import (
	"net/http"

	"example.com/design-workbench/server/internal/logic/sso"
	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/transport"
	"example.com/design-workbench/server/internal/types"
	"github.com/zeromicro/go-zero/rest/httpx"
)

func SSOExchangeHandler(svcCtx *svc.ServiceContext) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var req types.SSOExchangeReq
		if err := httpx.Parse(r, &req); err != nil {
			httpx.ErrorCtx(r.Context(), w, transport.ValidationError(err))
			return
		}
		l := sso.NewSSOExchangeLogic(r.Context(), svcCtx)

		resp, err := l.SSOExchange(&req)
		if err != nil {
			httpx.ErrorCtx(r.Context(), w, err)
		} else {
			httpx.OkJsonCtx(r.Context(), w, resp)
		}

	}
}

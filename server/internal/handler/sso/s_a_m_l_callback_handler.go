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

func SAMLCallbackHandler(svcCtx *svc.ServiceContext) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var req types.SSOCallbackReq
		if err := httpx.Parse(r, &req); err != nil {
			httpx.ErrorCtx(r.Context(), w, transport.ValidationError(err))
			return
		}
		l := sso.NewSAMLCallbackLogic(r.Context(), svcCtx)

		l.Serve(&req, w, r)

	}
}

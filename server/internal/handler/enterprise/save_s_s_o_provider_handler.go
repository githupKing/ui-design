// Code scaffolded by goctl. Transport-only customization.
package enterprise

import (
	"net/http"

	"example.com/design-workbench/server/internal/logic/enterprise"
	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/transport"
	"example.com/design-workbench/server/internal/types"
	"github.com/zeromicro/go-zero/rest/httpx"
)

func SaveSSOProviderHandler(svcCtx *svc.ServiceContext) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var req types.SaveSSOProviderReq
		if err := httpx.Parse(r, &req); err != nil {
			httpx.ErrorCtx(r.Context(), w, transport.ValidationError(err))
			return
		}
		l := enterprise.NewSaveSSOProviderLogic(r.Context(), svcCtx)

		err := l.SaveSSOProvider(&req)
		if err != nil {
			httpx.ErrorCtx(r.Context(), w, err)
		} else {
			httpx.Ok(w)
		}

	}
}

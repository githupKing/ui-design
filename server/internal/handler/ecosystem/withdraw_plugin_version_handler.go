// Code scaffolded by goctl. Transport-only customization.
package ecosystem

import (
	"net/http"

	"example.com/design-workbench/server/internal/logic/ecosystem"
	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/transport"
	"example.com/design-workbench/server/internal/types"
	"github.com/zeromicro/go-zero/rest/httpx"
)

func WithdrawPluginVersionHandler(svcCtx *svc.ServiceContext) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var req types.PluginVersionPathReq
		if err := httpx.Parse(r, &req); err != nil {
			httpx.ErrorCtx(r.Context(), w, transport.ValidationError(err))
			return
		}
		l := ecosystem.NewWithdrawPluginVersionLogic(r.Context(), svcCtx)

		err := l.WithdrawPluginVersion(&req)
		if err != nil {
			httpx.ErrorCtx(r.Context(), w, err)
		} else {
			httpx.Ok(w)
		}

	}
}

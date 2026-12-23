// Code scaffolded by goctl. Transport-only customization.
package files

import (
	"net/http"

	"example.com/design-workbench/server/internal/logic/files"
	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/transport"
	"example.com/design-workbench/server/internal/types"
	"github.com/zeromicro/go-zero/rest/httpx"
)

func NameVersionHandler(svcCtx *svc.ServiceContext) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var req types.NameVersionReq
		if err := httpx.Parse(r, &req); err != nil {
			httpx.ErrorCtx(r.Context(), w, transport.ValidationError(err))
			return
		}
		l := files.NewNameVersionLogic(r.Context(), svcCtx)

		err := l.NameVersion(&req)
		if err != nil {
			httpx.ErrorCtx(r.Context(), w, err)
		} else {
			httpx.Ok(w)
		}

	}
}

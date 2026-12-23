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

func BindPhoneHandler(svcCtx *svc.ServiceContext) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var req types.BindPhoneReq
		if err := httpx.Parse(r, &req); err != nil {
			httpx.ErrorCtx(r.Context(), w, transport.ValidationError(err))
			return
		}
		l := files.NewBindPhoneLogic(r.Context(), svcCtx)

		err := l.BindPhone(&req)
		if err != nil {
			httpx.ErrorCtx(r.Context(), w, err)
		} else {
			httpx.Ok(w)
		}

	}
}

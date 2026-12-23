// Code scaffolded by goctl. Transport-only customization.
package files

import (
	"net/http"

	"github.com/zeromicro/go-zero/rest/httpx"

	"example.com/design-workbench/server/internal/logic/files"
	"example.com/design-workbench/server/internal/svc"
)

func SendOldPhoneCodeHandler(svcCtx *svc.ServiceContext) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		l := files.NewSendOldPhoneCodeLogic(r.Context(), svcCtx)

		resp, err := l.SendOldPhoneCode()
		if err != nil {
			httpx.ErrorCtx(r.Context(), w, err)
		} else {
			httpx.OkJsonCtx(r.Context(), w, resp)
		}

	}
}

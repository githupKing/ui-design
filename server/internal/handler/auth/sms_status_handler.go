// Code scaffolded by goctl. Transport-only customization.
package auth

import (
	"net/http"

	"github.com/zeromicro/go-zero/rest/httpx"

	"example.com/design-workbench/server/internal/logic/auth"
	"example.com/design-workbench/server/internal/svc"
)

func SmsStatusHandler(svcCtx *svc.ServiceContext) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		l := auth.NewSmsStatusLogic(r.Context(), svcCtx)

		resp, err := l.SmsStatus()
		if err != nil {
			httpx.ErrorCtx(r.Context(), w, err)
		} else {
			httpx.OkJsonCtx(r.Context(), w, resp)
		}

	}
}

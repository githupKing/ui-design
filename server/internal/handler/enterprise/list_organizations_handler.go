// Code scaffolded by goctl. Transport-only customization.
package enterprise

import (
	"net/http"

	"github.com/zeromicro/go-zero/rest/httpx"

	"example.com/design-workbench/server/internal/logic/enterprise"
	"example.com/design-workbench/server/internal/svc"
)

func ListOrganizationsHandler(svcCtx *svc.ServiceContext) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		l := enterprise.NewListOrganizationsLogic(r.Context(), svcCtx)

		resp, err := l.ListOrganizations()
		if err != nil {
			httpx.ErrorCtx(r.Context(), w, err)
		} else {
			httpx.OkJsonCtx(r.Context(), w, resp)
		}

	}
}

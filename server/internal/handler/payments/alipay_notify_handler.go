// Code scaffolded by goctl. Transport-only customization.
package payments

import (
	"net/http"

	"example.com/design-workbench/server/internal/logic/payments"
	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/transport"
)

func AlipayNotifyHandler(svcCtx *svc.ServiceContext) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		l := payments.NewAlipayNotifyLogic(r.Context(), svcCtx)

		values, err := transport.ParseAlipayForm(w, r)
		if err == nil {
			err = l.AlipayNotify(values)
		}
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		if err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_, _ = w.Write([]byte("failure"))
			return
		}
		_, _ = w.Write([]byte("success"))

	}
}

// Code scaffolded by goctl. Transport-only customization.
package files

import (
	"net/http"
	"strconv"
	"time"

	"example.com/design-workbench/server/internal/logic/files"
	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/transport"
	"example.com/design-workbench/server/internal/types"
	"github.com/zeromicro/go-zero/rest/httpx"
)

func SyncFileHandler(svcCtx *svc.ServiceContext) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var req types.SyncFileReq
		if err := httpx.Parse(r, &req); err != nil {
			httpx.ErrorCtx(r.Context(), w, transport.ValidationError(err))
			return
		}
		l := files.NewSyncFileLogic(r.Context(), svcCtx)
		wait := time.Duration(0)
		if raw := r.URL.Query().Get("wait"); raw != "" {
			if ms, parseErr := strconv.Atoi(raw); parseErr == nil && ms > 0 && ms <= 1000 {
				wait = time.Duration(ms) * time.Millisecond
			}
		}

		resp, err := l.SyncFileWait(&req, wait)
		if err != nil {
			httpx.ErrorCtx(r.Context(), w, err)
		} else {
			httpx.OkJsonCtx(r.Context(), w, resp)
		}

	}
}

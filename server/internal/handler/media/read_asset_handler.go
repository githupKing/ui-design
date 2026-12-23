// Code scaffolded by goctl. Transport-only customization.
package media

import (
	"example.com/design-workbench/server/internal/logic/media"
	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/transport"
	"example.com/design-workbench/server/internal/types"
	"github.com/zeromicro/go-zero/rest/httpx"
	"io"
	"net/http"
	"strconv"
)

func ReadAssetHandler(svcCtx *svc.ServiceContext) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var req types.ReadAssetReq
		if err := httpx.Parse(r, &req); err != nil {
			httpx.ErrorCtx(r.Context(), w, transport.ValidationError(err))
			return
		}
		l := media.NewReadAssetLogic(r.Context(), svcCtx)

		// Add Open to ReadAssetLogic; it performs authorization and returns a stream.
		stream, err := l.Open(&req)
		if err != nil {
			httpx.ErrorCtx(r.Context(), w, err)
			return
		}
		defer stream.Body.Close()
		w.Header().Set("Content-Type", stream.ContentType)
		w.Header().Set("Content-Length", strconv.FormatInt(stream.Size, 10))
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.WriteHeader(http.StatusOK)
		// Headers are already sent: log copy errors, never append a JSON error body.
		if _, err := io.Copy(w, stream.Body); err != nil {
			l.Errorf("asset stream interrupted: %v", err)
		}

	}
}

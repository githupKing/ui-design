// Code scaffolded by goctl. Transport-only customization.
package {{.PkgName}}

import (
 "net/http"
 {{if eq .HandlerName "ReadAssetHandler"}}"io"
 "strconv"{{end}}
 {{if ne .HandlerName "AlipayNotifyHandler"}}"github.com/zeromicro/go-zero/rest/httpx"{{end}}
 {{if or .HasRequest (eq .HandlerName "AlipayNotifyHandler")}}"example.com/design-workbench/server/internal/transport"{{end}}
 {{.ImportPackages}}
)

{{if .HasDoc}}{{.Doc}}{{end}}
func {{.HandlerName}}(svcCtx *svc.ServiceContext) http.HandlerFunc {
 return func(w http.ResponseWriter, r *http.Request) {
  {{if .HasRequest}}var req types.{{.RequestType}}
  if err := {{if eq .HandlerName "ApplyOperationsHandler"}}transport.ParseOperations{{else}}httpx.Parse{{end}}(r, &req); err != nil {
   httpx.ErrorCtx(r.Context(), w, transport.ValidationError(err))
   return
  }
  {{end}}l := {{.LogicName}}.New{{.LogicType}}(r.Context(), svcCtx)
  {{if eq .HandlerName "AlipayNotifyHandler"}}
  values, err := transport.ParseAlipayForm(w,r)
  if err == nil { err = l.AlipayNotify(values) }
  w.Header().Set("Content-Type","text/plain; charset=utf-8")
  w.Header().Set("Cache-Control","no-store")
  if err != nil { w.WriteHeader(http.StatusBadRequest); _,_ = w.Write([]byte("failure")); return }
  _,_ = w.Write([]byte("success"))
  {{else if or (eq .HandlerName "OIDCCallbackHandler") (eq .HandlerName "SAMLCallbackHandler") (eq .HandlerName "SSOMetadataHandler")}}
  l.Serve(&req,w,r)
  {{else if eq .HandlerName "ReadAssetHandler"}}
  // Add Open to ReadAssetLogic; it performs authorization and returns a stream.
  stream, err := l.Open(&req)
  if err != nil { httpx.ErrorCtx(r.Context(), w, err); return }
  defer stream.Body.Close()
  w.Header().Set("Content-Type", stream.ContentType)
  w.Header().Set("Content-Length", strconv.FormatInt(stream.Size, 10))
  w.Header().Set("Cache-Control", "no-store")
  w.Header().Set("X-Content-Type-Options", "nosniff")
  w.WriteHeader(http.StatusOK)
  // Headers are already sent: log copy errors, never append a JSON error body.
  if _, err := io.Copy(w, stream.Body); err != nil { l.Errorf("asset stream interrupted: %v", err) }
  {{else}}
  {{if .HasResp}}resp, {{end}}err := l.{{.Call}}({{if .HasRequest}}&req{{end}})
  if err != nil { httpx.ErrorCtx(r.Context(), w, err) } else {
   {{if .HasResp}}httpx.OkJsonCtx(r.Context(), w, resp){{else}}httpx.Ok(w){{end}}
  }
  {{end}}
 }
}

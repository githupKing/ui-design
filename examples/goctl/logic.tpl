// Code scaffolded by goctl. Safe to edit.
// goctl {{.version}}
package {{.pkgName}}
import (
 {{.imports}}
 "example.com/design-workbench/server/internal/domain"
)
type {{.logic}} struct {
 logx.Logger
 ctx context.Context
 svcCtx *svc.ServiceContext
}
{{if .hasDoc}}{{.doc}}{{end}}
func New{{.logic}}(ctx context.Context, svcCtx *svc.ServiceContext) *{{.logic}} {
 return &{{.logic}}{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *{{.logic}}) {{.function}}({{.request}}) {{.responseType}} {
 {{if eq .responseType "error"}}return domain.NotImplemented(){{else}}return nil, domain.NotImplemented(){{end}}
}

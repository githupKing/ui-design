// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package ecosystem

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type ListPluginsLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewListPluginsLogic(ctx context.Context, svcCtx *svc.ServiceContext) *ListPluginsLogic {
	return &ListPluginsLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *ListPluginsLogic) ListPlugins(req *types.CatalogReq) (resp *types.PluginsResp, err error) {
	return listPlugins(l.ctx, l.svcCtx, req)
}

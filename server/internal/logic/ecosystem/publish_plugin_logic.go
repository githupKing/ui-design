// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package ecosystem

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type PublishPluginLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewPublishPluginLogic(ctx context.Context, svcCtx *svc.ServiceContext) *PublishPluginLogic {
	return &PublishPluginLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *PublishPluginLogic) PublishPlugin(req *types.PublishPluginReq) (resp *types.PluginInfo, err error) {
	return publishPlugin(l.ctx, l.svcCtx, req)
}

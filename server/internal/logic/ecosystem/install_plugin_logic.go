// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package ecosystem

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type InstallPluginLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewInstallPluginLogic(ctx context.Context, svcCtx *svc.ServiceContext) *InstallPluginLogic {
	return &InstallPluginLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *InstallPluginLogic) InstallPlugin(req *types.InstallPluginReq) error {
	return installPlugin(l.ctx, l.svcCtx, req)
}

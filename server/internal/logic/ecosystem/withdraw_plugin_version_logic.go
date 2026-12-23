// Code scaffolded by goctl. Safe to edit.
package ecosystem

import (
	"context"

	"example.com/design-workbench/server/internal/domain"
	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type WithdrawPluginVersionLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewWithdrawPluginVersionLogic(ctx context.Context, svcCtx *svc.ServiceContext) *WithdrawPluginVersionLogic {
	return &WithdrawPluginVersionLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *WithdrawPluginVersionLogic) WithdrawPluginVersion(req *types.PluginVersionPathReq) error {
	u, e := actor(l.ctx)
	if e != nil {
		return e
	}
	pid, e := id(req.PluginId)
	if e != nil {
		return e
	}
	if req.Version <= 0 {
		return domain.Invalid("插件版本无效")
	}
	return l.svcCtx.Workbench.WithdrawPluginVersion(l.ctx, u, pid, req.Version)
}

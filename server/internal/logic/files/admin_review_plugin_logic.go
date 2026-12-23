// Code scaffolded by goctl. Safe to edit.
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/google/uuid"
	"github.com/zeromicro/go-zero/core/logx"
)

type AdminReviewPluginLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewAdminReviewPluginLogic(ctx context.Context, svcCtx *svc.ServiceContext) *AdminReviewPluginLogic {
	return &AdminReviewPluginLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *AdminReviewPluginLogic) AdminReviewPlugin(req *types.AdminReviewPluginReq) (resp *types.PluginInfo, err error) {
	admin, e := owner(l.ctx)
	if e != nil {
		return nil, e
	}
	pid, e := uuid.Parse(req.PluginId)
	if e != nil {
		return nil, e
	}
	plugin, e := l.svcCtx.Workbench.AdminReviewPlugin(l.ctx, admin, pid, req.Version, req.Decision, req.Note)
	if e != nil {
		return nil, e
	}
	out := adminPluginInfo(plugin)
	return &out, nil
}

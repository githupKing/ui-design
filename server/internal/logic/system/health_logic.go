// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package system

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type HealthLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewHealthLogic(ctx context.Context, svcCtx *svc.ServiceContext) *HealthLogic {
	return &HealthLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *HealthLogic) Health() (resp *types.HealthResp, err error) {
	return &types.HealthResp{Status: "ok", Service: l.svcCtx.Config.Name, Version: "0.1.0"}, nil
}

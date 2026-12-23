// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package system

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"example.com/design-workbench/server/internal/domain"
	"github.com/zeromicro/go-zero/core/logx"
)

type ReadyLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewReadyLogic(ctx context.Context, svcCtx *svc.ServiceContext) *ReadyLogic {
	return &ReadyLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *ReadyLogic) Ready() (resp *types.ReadyResp, err error) {
	dependencies, ready := l.svcCtx.Ready(l.ctx)
	if !ready {
		return nil, domain.DependencyUnavailable(dependencies)
	}
	return &types.ReadyResp{Status: "ready", Dependencies: dependencies}, nil
}

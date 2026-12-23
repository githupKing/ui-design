// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type CheckLibrariesLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewCheckLibrariesLogic(ctx context.Context, svcCtx *svc.ServiceContext) *CheckLibrariesLogic {
	return &CheckLibrariesLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *CheckLibrariesLogic) CheckLibraries(req *types.CheckLibrariesReq) (resp *types.CheckLibrariesResp, err error) {
	return checkLibraries(l.ctx, l.svcCtx, req)
}

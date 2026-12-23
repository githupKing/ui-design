// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type OperationsAccessLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewOperationsAccessLogic(ctx context.Context, svcCtx *svc.ServiceContext) *OperationsAccessLogic {
	return &OperationsAccessLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *OperationsAccessLogic) OperationsAccess() (resp *types.OperationsAccessResp, err error) {
	id, e := owner(l.ctx)
	if e != nil {
		return nil, e
	}
	if _, e := l.svcCtx.Workbench.User(l.ctx, id); e != nil {
		return nil, e
	}
	return &types.OperationsAccessResp{CanManageBilling: false, CanManageOperations: l.svcCtx.Workbench.CanManageBilling(id)}, nil
}

// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type DecideTeamTransferLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewDecideTeamTransferLogic(ctx context.Context, svcCtx *svc.ServiceContext) *DecideTeamTransferLogic {
	return &DecideTeamTransferLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *DecideTeamTransferLogic) DecideTeamTransfer(req *types.DecideTeamTransferReq) (resp *types.TeamTransferInfo, err error) {
	id, e := owner(l.ctx)
	if e != nil {
		return nil, e
	}
	transfer, e := identifier(req.TransferId)
	if e != nil {
		return nil, e
	}
	item, e := l.svcCtx.Workbench.DecideTeamTransfer(l.ctx, id, transfer, req.Decision)
	if e != nil {
		return nil, e
	}
	return transferInfo(item), nil
}

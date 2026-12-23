// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type CreateTeamTransferLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewCreateTeamTransferLogic(ctx context.Context, svcCtx *svc.ServiceContext) *CreateTeamTransferLogic {
	return &CreateTeamTransferLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *CreateTeamTransferLogic) CreateTeamTransfer(req *types.CreateTeamTransferReq) (resp *types.TeamTransferInfo, err error) {
	id, e := owner(l.ctx)
	if e != nil {
		return nil, e
	}
	team, e := identifier(req.TeamId)
	if e != nil {
		return nil, e
	}
	target, e := identifier(req.RecipientId)
	if e != nil {
		return nil, e
	}
	key, e := identifier(req.ClientRequestId)
	if e != nil {
		return nil, e
	}
	item, e := l.svcCtx.Workbench.CreateTeamTransfer(l.ctx, id, team, target, key)
	if e != nil {
		return nil, e
	}
	return transferInfo(item), nil
}

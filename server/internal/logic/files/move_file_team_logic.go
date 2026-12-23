// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type MoveFileTeamLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewMoveFileTeamLogic(ctx context.Context, svcCtx *svc.ServiceContext) *MoveFileTeamLogic {
	return &MoveFileTeamLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *MoveFileTeamLogic) MoveFileTeam(req *types.MoveFileTeamReq) error {
	user, e := owner(l.ctx)
	if e != nil {
		return e
	}
	id, e := identifier(req.FileId)
	if e != nil {
		return e
	}
	team, e := optionalID(req.TeamId)
	if e != nil {
		return e
	}
	return l.svcCtx.Workbench.MoveFileTeam(l.ctx, user, id, team)
}

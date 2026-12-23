// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type DeleteTeamLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewDeleteTeamLogic(ctx context.Context, svcCtx *svc.ServiceContext) *DeleteTeamLogic {
	return &DeleteTeamLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *DeleteTeamLogic) DeleteTeam(req *types.TeamIdReq) error {
	user, e := owner(l.ctx)
	if e != nil {
		return e
	}
	id, e := identifier(req.TeamId)
	if e != nil {
		return e
	}
	return l.svcCtx.Workbench.DeleteTeam(l.ctx, user, id)
}

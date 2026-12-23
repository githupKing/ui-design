// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"strings"

	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type RenameTeamLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewRenameTeamLogic(ctx context.Context, svcCtx *svc.ServiceContext) *RenameTeamLogic {
	return &RenameTeamLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *RenameTeamLogic) RenameTeam(req *types.RenameTeamReq) (resp *types.TeamInfo, err error) {
	user, e := owner(l.ctx)
	if e != nil {
		return nil, e
	}
	id, e := identifier(req.TeamId)
	if e != nil {
		return nil, e
	}
	team, e := l.svcCtx.Workbench.RenameTeam(l.ctx, user, id, strings.TrimSpace(req.Name))
	if e != nil {
		return nil, e
	}
	return teamInfo(team), nil
}

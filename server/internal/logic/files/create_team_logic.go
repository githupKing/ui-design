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

type CreateTeamLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewCreateTeamLogic(ctx context.Context, svcCtx *svc.ServiceContext) *CreateTeamLogic {
	return &CreateTeamLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *CreateTeamLogic) CreateTeam(req *types.CreateTeamReq) (resp *types.TeamInfo, err error) {
	user, e := owner(l.ctx)
	if e != nil {
		return nil, e
	}
	key, e := identifier(req.ClientRequestId)
	if e != nil {
		return nil, e
	}
	team, e := l.svcCtx.Workbench.CreateTeam(l.ctx, user, key, strings.TrimSpace(req.Name))
	if e != nil {
		return nil, e
	}
	return teamInfo(team), nil
}

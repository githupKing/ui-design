// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type ListTeamsLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewListTeamsLogic(ctx context.Context, svcCtx *svc.ServiceContext) *ListTeamsLogic {
	return &ListTeamsLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *ListTeamsLogic) ListTeams() (resp *types.TeamsResp, err error) {
	user, e := owner(l.ctx)
	if e != nil {
		return nil, e
	}
	teams, e := l.svcCtx.Workbench.Teams(l.ctx, user)
	if e != nil {
		return nil, e
	}
	items := []types.TeamInfo{}
	for _, team := range teams {
		items = append(items, *teamInfo(team))
	}
	return &types.TeamsResp{Items: items}, nil
}

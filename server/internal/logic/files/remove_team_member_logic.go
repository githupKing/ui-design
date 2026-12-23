// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type RemoveTeamMemberLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewRemoveTeamMemberLogic(ctx context.Context, svcCtx *svc.ServiceContext) *RemoveTeamMemberLogic {
	return &RemoveTeamMemberLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *RemoveTeamMemberLogic) RemoveTeamMember(req *types.RemoveTeamMemberReq) error {
	user, e := owner(l.ctx)
	if e != nil {
		return e
	}
	id, e := identifier(req.TeamId)
	if e != nil {
		return e
	}
	member, e := identifier(req.UserId)
	if e != nil {
		return e
	}
	return l.svcCtx.Workbench.RemoveTeamMember(l.ctx, user, id, member)
}

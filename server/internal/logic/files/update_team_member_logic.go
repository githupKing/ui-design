// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type UpdateTeamMemberLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewUpdateTeamMemberLogic(ctx context.Context, svcCtx *svc.ServiceContext) *UpdateTeamMemberLogic {
	return &UpdateTeamMemberLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *UpdateTeamMemberLogic) UpdateTeamMember(req *types.UpdateTeamMemberReq) error {
	user, e := owner(l.ctx)
	if e != nil {
		return e
	}
	id, e := identifier(req.TeamId)
	if e != nil {
		return e
	}
	return l.svcCtx.Workbench.UpdateTeamMember(l.ctx, user, id, accountIdentifier(req.Account, req.Email), req.Role)
}

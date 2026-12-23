// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type ListTeamMembersLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewListTeamMembersLogic(ctx context.Context, svcCtx *svc.ServiceContext) *ListTeamMembersLogic {
	return &ListTeamMembersLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *ListTeamMembersLogic) ListTeamMembers(req *types.TeamMembersReq) (resp *types.MembersResp, err error) {
	user, e := owner(l.ctx)
	if e != nil {
		return nil, e
	}
	id, e := identifier(req.TeamId)
	if e != nil {
		return nil, e
	}
	members, e := l.svcCtx.Workbench.TeamMembers(l.ctx, user, id)
	if e != nil {
		return nil, e
	}
	items := []types.MemberInfo{}
	for _, m := range members {
		items = append(items, types.MemberInfo{UserId: m.UserID.String(), Email: m.Email, DisplayName: m.DisplayName, Role: m.Role})
	}
	return &types.MembersResp{TeamId: req.TeamId, Items: items}, nil
}

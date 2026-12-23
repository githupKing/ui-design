// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type ListMembersLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewListMembersLogic(ctx context.Context, svcCtx *svc.ServiceContext) *ListMembersLogic {
	return &ListMembersLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *ListMembersLogic) ListMembers(req *types.FileIdReq) (resp *types.MembersResp, err error) {
	id, err := owner(l.ctx)
	if err != nil {
		return nil, err
	}
	file, err := identifier(req.FileId)
	if err != nil {
		return nil, err
	}
	members, err := l.svcCtx.Workbench.Members(l.ctx, id, file)
	if err != nil {
		return nil, err
	}
	items := []types.MemberInfo{}
	for _, m := range members {
		items = append(items, types.MemberInfo{UserId: m.UserID.String(), Email: m.Email, DisplayName: m.DisplayName, Role: m.Role})
	}
	record, err := l.svcCtx.Workbench.File(l.ctx, id, file)
	if err != nil {
		return nil, err
	}
	return &types.MembersResp{TeamId: uuidText(record.TeamID), Items: items}, nil
}

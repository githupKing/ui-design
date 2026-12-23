// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package enterprise

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type ListOrgMembersLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewListOrgMembersLogic(ctx context.Context, svcCtx *svc.ServiceContext) *ListOrgMembersLogic {
	return &ListOrgMembersLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *ListOrgMembersLogic) ListOrgMembers(req *types.OrganizationReq) (resp *types.OrgMembersResp, err error) {
	return listOrgMembers(l.ctx, l.svcCtx, req)
}

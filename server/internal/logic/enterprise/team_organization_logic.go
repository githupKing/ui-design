// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package enterprise

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type TeamOrganizationLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewTeamOrganizationLogic(ctx context.Context, svcCtx *svc.ServiceContext) *TeamOrganizationLogic {
	return &TeamOrganizationLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *TeamOrganizationLogic) TeamOrganization(req *types.TeamOrganizationReq) error {
	return teamOrganization(l.ctx, l.svcCtx, req)
}

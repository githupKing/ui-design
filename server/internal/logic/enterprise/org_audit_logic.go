// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package enterprise

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type OrgAuditLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewOrgAuditLogic(ctx context.Context, svcCtx *svc.ServiceContext) *OrgAuditLogic {
	return &OrgAuditLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *OrgAuditLogic) OrgAudit(req *types.OrgAuditReq) (resp *types.OrgAuditResp, err error) {
	return orgAudit(l.ctx, l.svcCtx, req)
}

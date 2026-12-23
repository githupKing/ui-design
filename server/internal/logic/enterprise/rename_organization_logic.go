// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package enterprise

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type RenameOrganizationLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewRenameOrganizationLogic(ctx context.Context, svcCtx *svc.ServiceContext) *RenameOrganizationLogic {
	return &RenameOrganizationLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *RenameOrganizationLogic) RenameOrganization(req *types.RenameOrganizationReq) error {
	return renameOrganization(l.ctx, l.svcCtx, req)
}

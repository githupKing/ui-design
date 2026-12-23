// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"example.com/design-workbench/server/internal/domain"
	"github.com/zeromicro/go-zero/core/logx"
)

type AdminAccessLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewAdminAccessLogic(ctx context.Context, svcCtx *svc.ServiceContext) *AdminAccessLogic {
	return &AdminAccessLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *AdminAccessLogic) AdminAccess() (resp *types.AdminAccessResp, err error) {
	identity, ok := domain.BillingIdentityFrom(l.ctx)
	if !ok {
		return nil, domain.AuthRequired()
	}
	a := identity.Access
	return &types.AdminAccessResp{User: types.AdminAccessUser{Id: a.User.ID, ApplicationId: a.User.ApplicationID, Username: a.User.Username, Name: a.User.Name, Portal: a.User.Portal, TenantId: a.User.TenantID, ConsoleType: "platform"}, Roles: a.Roles, PermissionCodes: a.PermissionCodes, SuperAdmin: a.SuperAdmin, AccessVersion: a.AccessVersion, Menus: []string{}}, nil
}

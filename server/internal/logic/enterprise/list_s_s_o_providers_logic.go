// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package enterprise

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type ListSSOProvidersLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewListSSOProvidersLogic(ctx context.Context, svcCtx *svc.ServiceContext) *ListSSOProvidersLogic {
	return &ListSSOProvidersLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *ListSSOProvidersLogic) ListSSOProviders(req *types.OrganizationReq) (resp *types.SSOProvidersResp, err error) {
	return listSSOProviders(l.ctx, l.svcCtx, req)
}

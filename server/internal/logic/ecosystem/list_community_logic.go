// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package ecosystem

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type ListCommunityLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewListCommunityLogic(ctx context.Context, svcCtx *svc.ServiceContext) *ListCommunityLogic {
	return &ListCommunityLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *ListCommunityLogic) ListCommunity(req *types.CatalogReq) (resp *types.CommunityResp, err error) {
	return listCommunity(l.ctx, l.svcCtx, req)
}

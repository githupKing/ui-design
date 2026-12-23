// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package ecosystem

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type GetCommunityLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewGetCommunityLogic(ctx context.Context, svcCtx *svc.ServiceContext) *GetCommunityLogic {
	return &GetCommunityLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *GetCommunityLogic) GetCommunity(req *types.CommunityReq) (resp *types.CommunityDetailResp, err error) {
	return getCommunity(l.ctx, l.svcCtx, req)
}

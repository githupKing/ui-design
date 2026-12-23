// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package ecosystem

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type PublishCommunityLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewPublishCommunityLogic(ctx context.Context, svcCtx *svc.ServiceContext) *PublishCommunityLogic {
	return &PublishCommunityLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *PublishCommunityLogic) PublishCommunity(req *types.PublishCommunityReq) (resp *types.CommunityInfo, err error) {
	return publishCommunity(l.ctx, l.svcCtx, req)
}

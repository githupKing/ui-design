// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package ecosystem

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type WithdrawCommunityLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewWithdrawCommunityLogic(ctx context.Context, svcCtx *svc.ServiceContext) *WithdrawCommunityLogic {
	return &WithdrawCommunityLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *WithdrawCommunityLogic) WithdrawCommunity(req *types.CommunityReq) error {
	return withdrawCommunity(l.ctx, l.svcCtx, req)
}

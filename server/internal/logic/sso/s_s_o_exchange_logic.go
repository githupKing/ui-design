// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package sso

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type SSOExchangeLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewSSOExchangeLogic(ctx context.Context, svcCtx *svc.ServiceContext) *SSOExchangeLogic {
	return &SSOExchangeLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *SSOExchangeLogic) SSOExchange(req *types.SSOExchangeReq) (resp *types.LoginResp, err error) {
	return exchange(l.ctx, l.svcCtx, req)
}

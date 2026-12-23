// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package sso

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type SSOStartLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewSSOStartLogic(ctx context.Context, svcCtx *svc.ServiceContext) *SSOStartLogic {
	return &SSOStartLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *SSOStartLogic) SSOStart(req *types.SSOStartReq) (resp *types.SSOStartResp, err error) {
	return start(l.ctx, l.svcCtx, req)
}

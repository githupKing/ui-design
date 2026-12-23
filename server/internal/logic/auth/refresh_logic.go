// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package auth

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"example.com/design-workbench/server/internal/domain"
	"github.com/zeromicro/go-zero/core/logx"
)

type RefreshLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewRefreshLogic(ctx context.Context, svcCtx *svc.ServiceContext) *RefreshLogic {
	return &RefreshLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *RefreshLogic) Refresh(req *types.RefreshReq) (resp *types.LoginResp, err error) {
	if len(req.RefreshToken) > 128 {
		return nil, domain.AuthRequired()
	}
	user, session, refresh, err := l.svcCtx.Workbench.RefreshSession(l.ctx, req.RefreshToken, l.svcCtx.Config.Auth.AccessSecret)
	if err != nil {
		return nil, err
	}
	return sessionResponse(l.svcCtx, user, session, refresh)
}

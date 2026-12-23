// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package sso

import (
	"context"
	"net/http"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type OIDCCallbackLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewOIDCCallbackLogic(ctx context.Context, svcCtx *svc.ServiceContext) *OIDCCallbackLogic {
	return &OIDCCallbackLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *OIDCCallbackLogic) Serve(req *types.SSOCallbackReq, w http.ResponseWriter, r *http.Request) {
	callback(l.ctx, l.svcCtx, req, w, r, "oidc")
}

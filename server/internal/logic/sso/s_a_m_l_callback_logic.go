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

type SAMLCallbackLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewSAMLCallbackLogic(ctx context.Context, svcCtx *svc.ServiceContext) *SAMLCallbackLogic {
	return &SAMLCallbackLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *SAMLCallbackLogic) Serve(req *types.SSOCallbackReq, w http.ResponseWriter, r *http.Request) {
	callback(l.ctx, l.svcCtx, req, w, r, "saml")
}

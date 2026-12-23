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

type SSOMetadataLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewSSOMetadataLogic(ctx context.Context, svcCtx *svc.ServiceContext) *SSOMetadataLogic {
	return &SSOMetadataLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *SSOMetadataLogic) Serve(req *types.SSOCallbackReq, w http.ResponseWriter, r *http.Request) {
	metadata(l.ctx, l.svcCtx, req, w, r)
}

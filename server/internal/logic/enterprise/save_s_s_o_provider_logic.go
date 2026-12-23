// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package enterprise

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type SaveSSOProviderLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewSaveSSOProviderLogic(ctx context.Context, svcCtx *svc.ServiceContext) *SaveSSOProviderLogic {
	return &SaveSSOProviderLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *SaveSSOProviderLogic) SaveSSOProvider(req *types.SaveSSOProviderReq) error {
	return saveSSOProvider(l.ctx, l.svcCtx, req)
}

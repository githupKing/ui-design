// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type GetLibraryAudienceLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewGetLibraryAudienceLogic(ctx context.Context, svcCtx *svc.ServiceContext) *GetLibraryAudienceLogic {
	return &GetLibraryAudienceLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *GetLibraryAudienceLogic) GetLibraryAudience(req *types.FileIdReq) (resp *types.LibraryAudienceResp, err error) {
	return getLibraryAudience(l.ctx, l.svcCtx, req)
}

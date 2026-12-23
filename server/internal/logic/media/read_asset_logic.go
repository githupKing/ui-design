// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package media

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"example.com/design-workbench/server/internal/domain"
	"github.com/zeromicro/go-zero/core/logx"
)

type ReadAssetLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewReadAssetLogic(ctx context.Context, svcCtx *svc.ServiceContext) *ReadAssetLogic {
	return &ReadAssetLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *ReadAssetLogic) ReadAsset(req *types.ReadAssetReq) error {
	return domain.NotImplemented()
}

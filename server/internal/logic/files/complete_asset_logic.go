// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type CompleteAssetLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewCompleteAssetLogic(ctx context.Context, svcCtx *svc.ServiceContext) *CompleteAssetLogic {
	return &CompleteAssetLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *CompleteAssetLogic) CompleteAsset(req *types.AssetIdReq) (resp *types.AssetInfo, err error) {
	return l.complete(req)
}

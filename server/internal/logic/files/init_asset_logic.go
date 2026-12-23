// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type InitAssetLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewInitAssetLogic(ctx context.Context, svcCtx *svc.ServiceContext) *InitAssetLogic {
	return &InitAssetLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *InitAssetLogic) InitAsset(req *types.InitAssetReq) (resp *types.InitAssetResp, err error) {
	return l.init(req)
}

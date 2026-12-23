// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type PublishLibraryLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewPublishLibraryLogic(ctx context.Context, svcCtx *svc.ServiceContext) *PublishLibraryLogic {
	return &PublishLibraryLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *PublishLibraryLogic) PublishLibrary(req *types.PublishLibraryReq) (resp *types.LibraryInfo, err error) {
	return publishLibrary(l.ctx, l.svcCtx, req)
}

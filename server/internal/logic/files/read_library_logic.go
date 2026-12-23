// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type ReadLibraryLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewReadLibraryLogic(ctx context.Context, svcCtx *svc.ServiceContext) *ReadLibraryLogic {
	return &ReadLibraryLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *ReadLibraryLogic) ReadLibrary(req *types.ReadLibraryReq) (resp *types.LibraryResp, err error) {
	return readLibrary(l.ctx, l.svcCtx, req)
}

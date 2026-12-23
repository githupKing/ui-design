// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type LibraryHistoryLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewLibraryHistoryLogic(ctx context.Context, svcCtx *svc.ServiceContext) *LibraryHistoryLogic {
	return &LibraryHistoryLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *LibraryHistoryLogic) LibraryHistory(req *types.LibraryHistoryReq) (resp *types.LibraryHistoryResp, err error) {
	return libraryHistory(l.ctx, l.svcCtx, req)
}

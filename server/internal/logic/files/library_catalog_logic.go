// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type LibraryCatalogLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewLibraryCatalogLogic(ctx context.Context, svcCtx *svc.ServiceContext) *LibraryCatalogLogic {
	return &LibraryCatalogLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *LibraryCatalogLogic) LibraryCatalog() (resp *types.CheckLibrariesResp, err error) {
	return libraryCatalog(l.ctx, l.svcCtx)
}

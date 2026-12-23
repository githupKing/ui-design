// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package fonts

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type ListFileFontsLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewListFileFontsLogic(ctx context.Context, svcCtx *svc.ServiceContext) *ListFileFontsLogic {
	return &ListFileFontsLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *ListFileFontsLogic) ListFileFonts(req *types.FileFontsReq) (resp *types.TeamFontsResp, err error) {
	return l.list(req)
}

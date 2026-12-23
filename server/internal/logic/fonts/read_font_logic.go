// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package fonts

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type ReadFontLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewReadFontLogic(ctx context.Context, svcCtx *svc.ServiceContext) *ReadFontLogic {
	return &ReadFontLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *ReadFontLogic) ReadFont(req *types.ReadFontReq) (resp *types.FontContentResp, err error) {
	return l.read(req)
}

// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package fonts

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type ListTeamFontsLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewListTeamFontsLogic(ctx context.Context, svcCtx *svc.ServiceContext) *ListTeamFontsLogic {
	return &ListTeamFontsLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *ListTeamFontsLogic) ListTeamFonts(req *types.TeamIdReq) (resp *types.TeamFontsResp, err error) {
	return l.list(req)
}

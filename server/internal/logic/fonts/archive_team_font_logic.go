// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package fonts

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type ArchiveTeamFontLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewArchiveTeamFontLogic(ctx context.Context, svcCtx *svc.ServiceContext) *ArchiveTeamFontLogic {
	return &ArchiveTeamFontLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *ArchiveTeamFontLogic) ArchiveTeamFont(req *types.ArchiveTeamFontReq) error {
	return l.archive(req)
}

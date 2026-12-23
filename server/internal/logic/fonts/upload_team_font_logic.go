// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package fonts

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type UploadTeamFontLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewUploadTeamFontLogic(ctx context.Context, svcCtx *svc.ServiceContext) *UploadTeamFontLogic {
	return &UploadTeamFontLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *UploadTeamFontLogic) UploadTeamFont(req *types.UploadTeamFontReq) (resp *types.TeamFontsResp, err error) {
	return l.upload(req)
}

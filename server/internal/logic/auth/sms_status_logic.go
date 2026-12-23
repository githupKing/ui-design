// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package auth

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type SmsStatusLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewSmsStatusLogic(ctx context.Context, svcCtx *svc.ServiceContext) *SmsStatusLogic {
	return &SmsStatusLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *SmsStatusLogic) SmsStatus() (resp *types.SmsStatusResp, err error) {
	mode := "disabled"
	if l.svcCtx.SMS != nil {
		mode = l.svcCtx.Config.SMS.Mode
	}
	return &types.SmsStatusResp{Mode: mode}, nil
}

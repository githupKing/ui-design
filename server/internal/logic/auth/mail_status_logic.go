// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package auth

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type MailStatusLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewMailStatusLogic(ctx context.Context, svcCtx *svc.ServiceContext) *MailStatusLogic {
	return &MailStatusLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *MailStatusLogic) MailStatus() (resp *types.MailStatusResp, err error) {
	return &types.MailStatusResp{Mode: l.svcCtx.Config.Mail.DeliveryMode()}, nil
}

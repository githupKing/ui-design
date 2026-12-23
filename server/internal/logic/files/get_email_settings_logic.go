// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type GetEmailSettingsLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewGetEmailSettingsLogic(ctx context.Context, svcCtx *svc.ServiceContext) *GetEmailSettingsLogic {
	return &GetEmailSettingsLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *GetEmailSettingsLogic) GetEmailSettings() (resp *types.EmailSettingsResp, err error) {
	id, err := owner(l.ctx)
	if err != nil {
		return nil, err
	}
	user, err := l.svcCtx.Workbench.User(l.ctx, id)
	if err != nil {
		return nil, err
	}
	return &types.EmailSettingsResp{Email: user.Email, Verified: user.EmailVerifiedAt != nil, Notifications: user.NotificationMail, Mode: l.svcCtx.Config.Mail.DeliveryMode()}, nil
}

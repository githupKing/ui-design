// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"example.com/design-workbench/server/internal/domain"
	"github.com/zeromicro/go-zero/core/logx"
)

type SendOldPhoneCodeLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewSendOldPhoneCodeLogic(ctx context.Context, svcCtx *svc.ServiceContext) *SendOldPhoneCodeLogic {
	return &SendOldPhoneCodeLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *SendOldPhoneCodeLogic) SendOldPhoneCode() (resp *types.SendSmsResp, err error) {
	id, e := owner(l.ctx)
	if e != nil {
		return nil, e
	}
	user, e := l.svcCtx.Workbench.User(l.ctx, id)
	if e != nil {
		return nil, e
	}
	if user.Phone == nil {
		return nil, domain.Invalid("当前账号尚未绑定手机号")
	}
	c, e := l.svcCtx.Workbench.SendSMS(l.ctx, *user.Phone, "change_old", domain.ClientIP(l.ctx), l.svcCtx.Config.Auth.AccessSecret, &id, l.svcCtx.SMS)
	if e != nil {
		return nil, e
	}
	return smsResponse(c), nil
}

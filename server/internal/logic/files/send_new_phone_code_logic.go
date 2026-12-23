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

type SendNewPhoneCodeLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewSendNewPhoneCodeLogic(ctx context.Context, svcCtx *svc.ServiceContext) *SendNewPhoneCodeLogic {
	return &SendNewPhoneCodeLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *SendNewPhoneCodeLogic) SendNewPhoneCode(req *types.SendSmsReq) (resp *types.SendSmsResp, err error) {
	id, e := owner(l.ctx)
	if e != nil {
		return nil, e
	}
	c, e := l.svcCtx.Workbench.SendSMS(l.ctx, req.Phone, "change_new", domain.ClientIP(l.ctx), l.svcCtx.Config.Auth.AccessSecret, &id, l.svcCtx.SMS)
	if e != nil {
		return nil, e
	}
	return smsResponse(c), nil
}

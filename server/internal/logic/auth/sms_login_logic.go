// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package auth

import (
	"example.com/design-workbench/server/internal/domain"
	"github.com/google/uuid"

	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type SmsLoginLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewSmsLoginLogic(ctx context.Context, svcCtx *svc.ServiceContext) *SmsLoginLogic {
	return &SmsLoginLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *SmsLoginLogic) SmsLogin(req *types.SmsLoginReq) (resp *types.LoginResp, err error) {
	if l.svcCtx.SMS == nil {
		return nil, &domain.Error{Status: 503, Code: "SMS_UNAVAILABLE", Message: "短信登录暂未启用"}
	}
	id, e := uuid.Parse(req.ChallengeId)
	if e != nil {
		return nil, domain.Invalid("验证码无效或已过期")
	}
	user, e := l.svcCtx.Workbench.VerifySMS(l.ctx, id, req.Phone, req.Code, "signin", l.svcCtx.Config.Auth.AccessSecret, nil, l.svcCtx.Config.RegistrationEnabled)
	if e != nil {
		return nil, e
	}
	session, refresh, e := l.svcCtx.Workbench.NewSession(l.ctx, user.ID, user.PasswordHash, *user.Phone)
	if e != nil {
		return nil, e
	}
	return sessionResponse(l.svcCtx, user, session, refresh)
}

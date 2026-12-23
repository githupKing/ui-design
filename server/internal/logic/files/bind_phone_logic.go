// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"example.com/design-workbench/server/internal/domain"

	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type BindPhoneLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewBindPhoneLogic(ctx context.Context, svcCtx *svc.ServiceContext) *BindPhoneLogic {
	return &BindPhoneLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *BindPhoneLogic) BindPhone(req *types.BindPhoneReq) error {
	id, e := owner(l.ctx)
	if e != nil {
		return e
	}
	if l.svcCtx.SMS == nil {
		return &domain.Error{Status: 503, Code: "SMS_UNAVAILABLE", Message: "短信服务暂未启用"}
	}
	user, e := l.svcCtx.Workbench.User(l.ctx, id)
	if e != nil {
		return e
	}
	if user.PasswordHash != "" {
		user, e = verifyPassword(l.ctx, l.svcCtx, id, req.Password)
		if e != nil {
			return e
		}
	}
	challenge, e := identifier(req.ChallengeId)
	if e != nil {
		return e
	}
	_, e = l.svcCtx.Workbench.VerifySMS(l.ctx, challenge, req.Phone, req.Code, "bind", l.svcCtx.Config.Auth.AccessSecret, &id, false, user.PasswordHash)
	return e
}

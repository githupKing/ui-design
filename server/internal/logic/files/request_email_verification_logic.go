// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"github.com/zeromicro/go-zero/core/logx"
)

type RequestEmailVerificationLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewRequestEmailVerificationLogic(ctx context.Context, svcCtx *svc.ServiceContext) *RequestEmailVerificationLogic {
	return &RequestEmailVerificationLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *RequestEmailVerificationLogic) RequestEmailVerification() error {
	id, err := owner(l.ctx)
	if err != nil {
		return err
	}
	user, err := l.svcCtx.Workbench.User(l.ctx, id)
	if err != nil {
		return err
	}
	return l.svcCtx.Workbench.RequestMailToken(l.ctx, user.Email, "verify", l.svcCtx.Config.Auth.AccessSecret)
}

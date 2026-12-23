// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package auth

import (
	"context"
	"strings"
	"time"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"example.com/design-workbench/server/internal/domain"
	"github.com/zeromicro/go-zero/core/logx"
)

type ResetPasswordLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewResetPasswordLogic(ctx context.Context, svcCtx *svc.ServiceContext) *ResetPasswordLogic {
	return &ResetPasswordLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *ResetPasswordLogic) ResetPassword(req *types.ResetPasswordReq) error {
	email, err := normalizeEmail(req.Email)
	if err != nil {
		return domain.AuthRequired()
	}
	if !l.svcCtx.AuthLimit.Allow("recovery:"+email, 5, 15*time.Minute) {
		return rateLimited()
	}
	if len(req.Code) != 43 && !(strings.HasPrefix(req.Code, "email.") && len(req.Code) == 86) {
		return domain.AuthRequired()
	}
	if err = domain.PasswordValid(req.NewPassword); err != nil {
		return err
	}
	select {
	case l.svcCtx.AuthSlots <- struct{}{}:
		defer func() { <-l.svcCtx.AuthSlots }()
	default:
		return domain.DependencyUnavailable(nil)
	}
	hash, err := domain.HashPassword(req.NewPassword)
	if err != nil {
		return err
	}
	return l.svcCtx.Workbench.RecoverPassword(l.ctx, email, req.Code, hash)
}

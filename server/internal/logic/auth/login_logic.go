// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package auth

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"errors"
	"example.com/design-workbench/server/internal/domain"
	"github.com/zeromicro/go-zero/core/logx"
	"gorm.io/gorm"
	"time"
)

type LoginLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewLoginLogic(ctx context.Context, svcCtx *svc.ServiceContext) *LoginLogic {
	return &LoginLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *LoginLogic) Login(req *types.LoginReq) (resp *types.LoginResp, err error) {
	email, err := normalizeEmail(req.Email)
	if err != nil || len(req.Password) > 512 {
		return nil, invalidLogin()
	}
	if !l.svcCtx.AuthLimit.Allow("login:"+email, 10, 15*time.Minute) {
		return nil, rateLimited()
	}
	select {
	case l.svcCtx.AuthSlots <- struct{}{}:
		defer func() { <-l.svcCtx.AuthSlots }()
	default:
		return nil, domain.DependencyUnavailable(nil)
	}
	user, err := l.svcCtx.Workbench.UserByEmail(l.ctx, email)
	if err != nil && !errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, err
	}
	hash := user.PasswordHash
	if err != nil {
		hash = dummyPasswordHash
	}
	valid := domain.CheckPassword(hash, req.Password)
	if err != nil || !valid || user.DisabledAt != nil {
		return nil, invalidLogin()
	}
	session, refresh, err := l.svcCtx.Workbench.NewSession(l.ctx, user.ID, user.PasswordHash)
	if err != nil {
		return nil, err
	}
	return sessionResponse(l.svcCtx, user, session, refresh)
}

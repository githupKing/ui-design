// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package auth

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"example.com/design-workbench/server/internal/domain"
	"example.com/design-workbench/server/internal/model"
	"github.com/google/uuid"
	"github.com/zeromicro/go-zero/core/logx"
	"time"
)

type RegisterLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewRegisterLogic(ctx context.Context, svcCtx *svc.ServiceContext) *RegisterLogic {
	return &RegisterLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *RegisterLogic) Register(req *types.RegisterReq) (resp *types.UserInfo, err error) {
	if !l.svcCtx.Config.RegistrationEnabled {
		return nil, &domain.Error{Status: 403, Code: "REGISTRATION_DISABLED", Message: "当前环境未开放注册"}
	}
	email, name, err := registration(req)
	if err != nil {
		return nil, err
	}
	if !l.svcCtx.AuthLimit.Allow("register:"+email, 3, time.Hour) {
		return nil, rateLimited()
	}
	select {
	case l.svcCtx.AuthSlots <- struct{}{}:
		defer func() { <-l.svcCtx.AuthSlots }()
	default:
		return nil, domain.DependencyUnavailable(nil)
	}
	hash, err := domain.HashPassword(req.Password)
	if err != nil {
		return nil, err
	}
	user := model.User{ID: uuid.New(), Email: email, DisplayName: name, PasswordHash: hash}
	if err = l.svcCtx.Workbench.CreateUser(l.ctx, &user); err != nil {
		return nil, err
	}
	return userInfo(user), nil
}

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

type ChangePasswordLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewChangePasswordLogic(ctx context.Context, svcCtx *svc.ServiceContext) *ChangePasswordLogic {
	return &ChangePasswordLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *ChangePasswordLogic) ChangePassword(req *types.ChangePasswordReq) error {
	id, err := owner(l.ctx)
	if err != nil {
		return err
	}
	if err = domain.PasswordValid(req.NewPassword); err != nil {
		return err
	}
	user, err := verifyPassword(l.ctx, l.svcCtx, id, req.CurrentPassword)
	if err != nil {
		return err
	}
	hash, err := hashNewPassword(l.svcCtx, req.NewPassword)
	if err != nil {
		return err
	}
	return l.svcCtx.Workbench.ChangePassword(l.ctx, id, user.PasswordHash, hash)
}

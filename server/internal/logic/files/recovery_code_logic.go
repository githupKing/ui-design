// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type RecoveryCodeLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewRecoveryCodeLogic(ctx context.Context, svcCtx *svc.ServiceContext) *RecoveryCodeLogic {
	return &RecoveryCodeLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *RecoveryCodeLogic) RecoveryCode(req *types.RecoveryCodeReq) (resp *types.RecoveryCodeResp, err error) {
	id, err := owner(l.ctx)
	if err != nil {
		return nil, err
	}
	user, err := verifyPassword(l.ctx, l.svcCtx, id, req.Password)
	if err != nil {
		return nil, err
	}
	code, err := l.svcCtx.Workbench.GenerateRecovery(l.ctx, id, user.PasswordHash)
	if err != nil {
		return nil, err
	}
	return &types.RecoveryCodeResp{Code: code}, nil
}

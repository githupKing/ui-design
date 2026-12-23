// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"
	"time"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"example.com/design-workbench/server/internal/domain"
	"github.com/zeromicro/go-zero/core/logx"
)

type VerifyEmailLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewVerifyEmailLogic(ctx context.Context, svcCtx *svc.ServiceContext) *VerifyEmailLogic {
	return &VerifyEmailLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *VerifyEmailLogic) VerifyEmail(req *types.VerifyEmailReq) error {
	id, err := owner(l.ctx)
	if err != nil {
		return err
	}
	if !l.svcCtx.AuthLimit.Allow("email-verify:"+id.String(), 10, time.Hour) {
		return &domain.Error{Status: 429, Code: "RATE_LIMITED", Message: "验证次数过多，请稍后再试"}
	}
	return l.svcCtx.Workbench.VerifyEmail(l.ctx, id, req.Code)
}

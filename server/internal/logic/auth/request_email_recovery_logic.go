// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package auth

import (
	"context"
	"time"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"example.com/design-workbench/server/internal/domain"
	"github.com/zeromicro/go-zero/core/logx"
)

type RequestEmailRecoveryLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewRequestEmailRecoveryLogic(ctx context.Context, svcCtx *svc.ServiceContext) *RequestEmailRecoveryLogic {
	return &RequestEmailRecoveryLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *RequestEmailRecoveryLogic) RequestEmailRecovery(req *types.RequestEmailRecoveryReq) error {
	email, err := normalizeEmail(req.Email)
	if err != nil {
		return domain.InvalidRequest()
	}
	if !l.svcCtx.Workbench.MailEnabled {
		return domain.DependencyUnavailable(nil)
	}
	if !l.svcCtx.AuthLimit.Allow("email-recovery:"+email, 5, time.Hour) {
		return rateLimited()
	}
	return l.svcCtx.Workbench.RequestMailToken(l.ctx, email, "recover", l.svcCtx.Config.Auth.AccessSecret)
}

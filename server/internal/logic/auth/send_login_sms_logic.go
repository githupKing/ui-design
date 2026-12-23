// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package auth

import (
	"example.com/design-workbench/server/internal/domain"
	"time"

	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type SendLoginSmsLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewSendLoginSmsLogic(ctx context.Context, svcCtx *svc.ServiceContext) *SendLoginSmsLogic {
	return &SendLoginSmsLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *SendLoginSmsLogic) SendLoginSms(req *types.SendSmsReq) (resp *types.SendSmsResp, err error) {
	c, e := l.svcCtx.Workbench.SendSMS(l.ctx, req.Phone, "signin", domain.ClientIP(l.ctx), l.svcCtx.Config.Auth.AccessSecret, nil, l.svcCtx.SMS)
	if e != nil {
		return nil, e
	}
	return &types.SendSmsResp{ChallengeId: c.ID.String(), ExpiresAt: c.ExpiresAt.Format(time.RFC3339), RetryAfterSeconds: 60}, nil
}

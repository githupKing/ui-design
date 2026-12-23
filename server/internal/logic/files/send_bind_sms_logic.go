// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"example.com/design-workbench/server/internal/domain"
	"time"

	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type SendBindSmsLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewSendBindSmsLogic(ctx context.Context, svcCtx *svc.ServiceContext) *SendBindSmsLogic {
	return &SendBindSmsLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *SendBindSmsLogic) SendBindSms(req *types.SendSmsReq) (resp *types.SendSmsResp, err error) {
	id, e := owner(l.ctx)
	if e != nil {
		return nil, e
	}
	c, e := l.svcCtx.Workbench.SendSMS(l.ctx, req.Phone, "bind", domain.ClientIP(l.ctx), l.svcCtx.Config.Auth.AccessSecret, &id, l.svcCtx.SMS)
	if e != nil {
		return nil, e
	}
	return &types.SendSmsResp{ChallengeId: c.ID.String(), ExpiresAt: c.ExpiresAt.Format(time.RFC3339), RetryAfterSeconds: 60}, nil
}

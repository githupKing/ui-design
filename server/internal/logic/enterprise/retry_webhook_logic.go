// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package enterprise

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type RetryWebhookLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewRetryWebhookLogic(ctx context.Context, svcCtx *svc.ServiceContext) *RetryWebhookLogic {
	return &RetryWebhookLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *RetryWebhookLogic) RetryWebhook(req *types.RetryWebhookReq) error {
	return retryWebhook(l.ctx, l.svcCtx, req)
}

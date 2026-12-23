// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package enterprise

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type WebhookDeliveriesLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewWebhookDeliveriesLogic(ctx context.Context, svcCtx *svc.ServiceContext) *WebhookDeliveriesLogic {
	return &WebhookDeliveriesLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *WebhookDeliveriesLogic) WebhookDeliveries(req *types.WebhookDeliveriesReq) (resp *types.WebhookDeliveriesResp, err error) {
	return webhookDeliveries(l.ctx, l.svcCtx, req)
}

// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package enterprise

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type SaveWebhookLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewSaveWebhookLogic(ctx context.Context, svcCtx *svc.ServiceContext) *SaveWebhookLogic {
	return &SaveWebhookLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *SaveWebhookLogic) SaveWebhook(req *types.SaveWebhookReq) (resp *types.WebhookSecretResp, err error) {
	return saveWebhook(l.ctx, l.svcCtx, req)
}

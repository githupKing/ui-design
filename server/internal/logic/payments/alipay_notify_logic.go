// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package payments

import (
	"context"
	"net/url"

	"example.com/design-workbench/server/internal/domain"
	"example.com/design-workbench/server/internal/svc"
	"github.com/zeromicro/go-zero/core/logx"
)

type AlipayNotifyLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewAlipayNotifyLogic(ctx context.Context, svcCtx *svc.ServiceContext) *AlipayNotifyLogic {
	return &AlipayNotifyLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *AlipayNotifyLogic) AlipayNotify(values url.Values) error {
	if l.svcCtx.Alipay == nil {
		return &domain.Error{Status: 503, Code: "PAYMENT_UNAVAILABLE", Message: "支付未启用"}
	}
	result, err := l.svcCtx.Alipay.Notification(values)
	if err != nil {
		return err
	}
	return l.svcCtx.Workbench.ApplyPayment(l.ctx, result)
}

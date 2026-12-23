// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type AdminRetryBillingJobLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewAdminRetryBillingJobLogic(ctx context.Context, svcCtx *svc.ServiceContext) *AdminRetryBillingJobLogic {
	return &AdminRetryBillingJobLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *AdminRetryBillingJobLogic) AdminRetryBillingJob(req *types.RetryBillingJobReq) (resp *types.AdminOrderInfo, err error) {
	actor, e := owner(l.ctx)
	if e != nil {
		return nil, e
	}
	order, e := identifier(req.OrderId)
	if e != nil {
		return nil, e
	}
	job, e := identifier(req.JobId)
	if e != nil {
		return nil, e
	}
	item, e := l.svcCtx.Workbench.AdminOrder(l.ctx, actor, order)
	if e != nil {
		return nil, e
	}
	if l.svcCtx.Alipay == nil {
		return nil, paymentUnavailable()
	}
	app, seller := l.svcCtx.Alipay.Identity()
	if item.Order.AppID != app || item.Order.SellerID != seller {
		return nil, paymentUnavailable()
	}
	if e = l.svcCtx.Workbench.RetryBillingJob(l.ctx, actor, order, job); e != nil {
		return nil, e
	}
	item, e = l.svcCtx.Workbench.AdminOrder(l.ctx, actor, order)
	if e != nil {
		return nil, e
	}
	return adminOrderInfo(item, true), nil
}

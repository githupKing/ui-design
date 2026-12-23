// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type AdminDecideRefundLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewAdminDecideRefundLogic(ctx context.Context, svcCtx *svc.ServiceContext) *AdminDecideRefundLogic {
	return &AdminDecideRefundLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *AdminDecideRefundLogic) AdminDecideRefund(req *types.DecideRefundReq) (resp *types.AdminOrderInfo, err error) {
	actor, e := owner(l.ctx)
	if e != nil {
		return nil, e
	}
	order, e := identifier(req.OrderId)
	if e != nil {
		return nil, e
	}
	refund, e := identifier(req.RefundId)
	if e != nil {
		return nil, e
	}
	key, e := identifier(req.ClientRequestId)
	if e != nil {
		return nil, e
	}
	item, e := l.svcCtx.Workbench.AdminOrder(l.ctx, actor, order)
	if e != nil {
		return nil, e
	}
	if req.Decision == "approve" {
		if l.svcCtx.Alipay == nil {
			return nil, paymentUnavailable()
		}
		app, seller := l.svcCtx.Alipay.Identity()
		if item.Order.AppID != app || item.Order.SellerID != seller {
			return nil, paymentUnavailable()
		}
	}
	if e = l.svcCtx.Workbench.DecideRefund(l.ctx, actor, order, refund, key, req.Decision, req.Note); e != nil {
		return nil, e
	}
	item, e = l.svcCtx.Workbench.AdminOrder(l.ctx, actor, order)
	if e != nil {
		return nil, e
	}
	return adminOrderInfo(item, l.svcCtx.Alipay != nil), nil
}

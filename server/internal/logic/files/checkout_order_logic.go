// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"example.com/design-workbench/server/internal/domain"
	"example.com/design-workbench/server/internal/model"

	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type CheckoutOrderLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewCheckoutOrderLogic(ctx context.Context, svcCtx *svc.ServiceContext) *CheckoutOrderLogic {
	return &CheckoutOrderLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *CheckoutOrderLogic) CheckoutOrder(req *types.OrderIdReq) (resp *types.CheckoutResp, err error) {
	user, e := owner(l.ctx)
	if e != nil {
		return nil, e
	}
	if l.svcCtx.Alipay == nil {
		return nil, paymentUnavailable()
	}
	id, e := identifier(req.OrderId)
	if e != nil {
		return nil, e
	}
	order, e := l.svcCtx.Workbench.Order(l.ctx, user, id)
	if e != nil {
		return nil, e
	}
	app, seller := l.svcCtx.Alipay.Identity()
	if app != order.AppID || seller != order.SellerID {
		return nil, paymentUnavailable()
	}
	if order.Status != "pending" {
		return nil, domain.Invalid("订单已完成或关闭")
	}
	p, _ := model.FindPlan(order.Plan)
	url, e := l.svcCtx.Alipay.Checkout(order.ID.String(), "界舟设计 "+p.Name+"年度套餐", order.Amount, order.ExpiresAt)
	if e != nil {
		return nil, domain.Invalid(e.Error())
	}
	return &types.CheckoutResp{Url: url}, nil
}

// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type RefreshOrderLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewRefreshOrderLogic(ctx context.Context, svcCtx *svc.ServiceContext) *RefreshOrderLogic {
	return &RefreshOrderLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *RefreshOrderLogic) RefreshOrder(req *types.OrderIdReq) (resp *types.OrderInfo, err error) {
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
	if e = l.svcCtx.Workbench.ScheduleOrderQuery(l.ctx, user, id); e != nil {
		return nil, e
	}
	return orderInfo(order), nil
}

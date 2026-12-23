// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type CreateOrderLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewCreateOrderLogic(ctx context.Context, svcCtx *svc.ServiceContext) *CreateOrderLogic {
	return &CreateOrderLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *CreateOrderLogic) CreateOrder(req *types.CreateOrderReq) (resp *types.OrderInfo, err error) {
	user, e := owner(l.ctx)
	if e != nil {
		return nil, e
	}
	if l.svcCtx.Alipay == nil {
		return nil, paymentUnavailable()
	}
	key, e := identifier(req.ClientRequestId)
	if e != nil {
		return nil, e
	}
	app, seller := l.svcCtx.Alipay.Identity()
	order, e := l.svcCtx.Workbench.CreateOrder(l.ctx, user, key, req.Plan, app, seller)
	if e != nil {
		return nil, e
	}
	return orderInfo(order), nil
}

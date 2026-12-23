// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type GetOrderLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewGetOrderLogic(ctx context.Context, svcCtx *svc.ServiceContext) *GetOrderLogic {
	return &GetOrderLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *GetOrderLogic) GetOrder(req *types.OrderIdReq) (resp *types.OrderInfo, err error) {
	user, e := owner(l.ctx)
	if e != nil {
		return nil, e
	}
	id, e := identifier(req.OrderId)
	if e != nil {
		return nil, e
	}
	order, e := l.svcCtx.Workbench.Order(l.ctx, user, id)
	if e != nil {
		return nil, e
	}
	return orderInfo(order), nil
}

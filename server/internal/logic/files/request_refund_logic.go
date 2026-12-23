// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type RequestRefundLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewRequestRefundLogic(ctx context.Context, svcCtx *svc.ServiceContext) *RequestRefundLogic {
	return &RequestRefundLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *RequestRefundLogic) RequestRefund(req *types.RequestRefundReq) (resp *types.OrderInfo, err error) {
	user, e := owner(l.ctx)
	if e != nil {
		return nil, e
	}
	id, e := identifier(req.OrderId)
	if e != nil {
		return nil, e
	}
	key, e := identifier(req.ClientRequestId)
	if e != nil {
		return nil, e
	}
	if e = l.svcCtx.Workbench.RequestRefund(l.ctx, user, id, key, req.Reason); e != nil {
		return nil, e
	}
	order, e := l.svcCtx.Workbench.Order(l.ctx, user, id)
	if e != nil {
		return nil, e
	}
	return orderInfo(order), nil
}

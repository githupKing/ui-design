// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type AdminResolveOrderLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewAdminResolveOrderLogic(ctx context.Context, svcCtx *svc.ServiceContext) *AdminResolveOrderLogic {
	return &AdminResolveOrderLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *AdminResolveOrderLogic) AdminResolveOrder(req *types.ResolveOrderReq) (resp *types.AdminOrderInfo, err error) {
	id, e := owner(l.ctx)
	if e != nil {
		return nil, e
	}
	order, e := identifier(req.OrderId)
	if e != nil {
		return nil, e
	}
	key, e := identifier(req.ClientRequestId)
	if e != nil {
		return nil, e
	}
	if e := l.svcCtx.Workbench.ResolveOrder(l.ctx, id, order, key, req.Action, req.Note, req.RefundReference); e != nil {
		return nil, e
	}
	item, e := l.svcCtx.Workbench.AdminOrder(l.ctx, id, order)
	if e != nil {
		return nil, e
	}
	return adminOrderInfo(item, l.svcCtx.Alipay != nil), nil
}

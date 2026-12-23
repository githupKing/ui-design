// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type AdminGetOrderLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewAdminGetOrderLogic(ctx context.Context, svcCtx *svc.ServiceContext) *AdminGetOrderLogic {
	return &AdminGetOrderLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *AdminGetOrderLogic) AdminGetOrder(req *types.OrderIdReq) (resp *types.AdminOrderInfo, err error) {
	id, e := owner(l.ctx)
	if e != nil {
		return nil, e
	}
	order, e := identifier(req.OrderId)
	if e != nil {
		return nil, e
	}
	item, e := l.svcCtx.Workbench.AdminOrder(l.ctx, id, order)
	if e != nil {
		return nil, e
	}
	return adminOrderInfo(item, l.svcCtx.Alipay != nil), nil
}

// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type AdminListOrdersLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewAdminListOrdersLogic(ctx context.Context, svcCtx *svc.ServiceContext) *AdminListOrdersLogic {
	return &AdminListOrdersLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *AdminListOrdersLogic) AdminListOrders(req *types.AdminOrdersReq) (resp *types.AdminOrdersResp, err error) {
	id, e := owner(l.ctx)
	if e != nil {
		return nil, e
	}
	items, total, e := l.svcCtx.Workbench.AdminOrders(l.ctx, id, req.Page, req.PageSize, req.Status, req.Query)
	if e != nil {
		return nil, e
	}
	out := &types.AdminOrdersResp{Items: []types.AdminOrderInfo{}, Total: total}
	for _, item := range items {
		out.Items = append(out.Items, *adminOrderInfo(item, l.svcCtx.Alipay != nil))
	}
	return out, nil
}

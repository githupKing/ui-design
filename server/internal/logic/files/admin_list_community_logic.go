// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"example.com/design-workbench/server/internal/logic/catalog"
	"github.com/zeromicro/go-zero/core/logx"
)

type AdminListCommunityLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewAdminListCommunityLogic(ctx context.Context, svcCtx *svc.ServiceContext) *AdminListCommunityLogic {
	return &AdminListCommunityLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *AdminListCommunityLogic) AdminListCommunity(req *types.AdminPluginListReq) (resp *types.CommunityResp, err error) {
	if _, e := owner(l.ctx); e != nil {
		return nil, e
	}
	items, total, e := l.svcCtx.Workbench.AdminCommunity(l.ctx, req.Status, req.Page, req.PageSize)
	if e != nil {
		return nil, e
	}
	resp = &types.CommunityResp{Items: []types.CommunityInfo{}, Total: total}
	for _, p := range items {
		resp.Items = append(resp.Items, *catalog.Resource(p))
	}
	return resp, nil
}

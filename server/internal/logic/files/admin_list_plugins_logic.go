// Code scaffolded by goctl. Safe to edit.
package files

import (
	"context"

	"example.com/design-workbench/server/internal/model"
	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type AdminListPluginsLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewAdminListPluginsLogic(ctx context.Context, svcCtx *svc.ServiceContext) *AdminListPluginsLogic {
	return &AdminListPluginsLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *AdminListPluginsLogic) AdminListPlugins(req *types.AdminPluginListReq) (resp *types.AdminPluginListResp, err error) {
	if _, e := owner(l.ctx); e != nil {
		return nil, e
	}
	items, total, e := l.svcCtx.Workbench.AdminPlugins(l.ctx, req.Status, req.Page, req.PageSize)
	if e != nil {
		return nil, e
	}
	resp = &types.AdminPluginListResp{Items: []types.PluginInfo{}, Total: total}
	for _, item := range items {
		resp.Items = append(resp.Items, adminPluginInfo(item))
	}
	return resp, nil
}
func adminPluginInfo(p model.DesignPlugin) types.PluginInfo {
	org := ""
	if p.OrganizationID != nil {
		org = p.OrganizationID.String()
	}
	return types.PluginInfo{Id: p.ID.String(), OwnerId: p.OwnerID.String(), OrganizationId: org, Name: p.Name, Description: p.Description, Scope: p.Scope, Version: p.CurrentVersion, InstalledVersion: 0, Author: p.Author, ReviewStatus: p.ReviewStatus, ReviewNote: p.ReviewNote}
}

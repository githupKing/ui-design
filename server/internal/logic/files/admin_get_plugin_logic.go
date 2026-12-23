// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"encoding/json"
	"github.com/zeromicro/go-zero/core/logx"
)

type AdminGetPluginLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewAdminGetPluginLogic(ctx context.Context, svcCtx *svc.ServiceContext) *AdminGetPluginLogic {
	return &AdminGetPluginLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *AdminGetPluginLogic) AdminGetPlugin(req *types.PluginReq) (resp *types.PluginDetailResp, err error) {
	if _, e := owner(l.ctx); e != nil {
		return nil, e
	}
	id, e := identifier(req.PluginId)
	if e != nil {
		return nil, e
	}
	p, v, e := l.svcCtx.Workbench.AdminPlugin(l.ctx, id)
	if e != nil {
		return nil, e
	}
	var permissions []string
	if e = json.Unmarshal(v.Permissions, &permissions); e != nil {
		return nil, e
	}
	return &types.PluginDetailResp{Plugin: adminPluginInfo(p), Version: v.Version, Hash: v.ContentHash, Permissions: permissions, Source: v.Source}, nil
}

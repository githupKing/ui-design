// Code scaffolded by goctl. Safe to edit.
package ecosystem

import (
	"context"
	"encoding/json"
	"time"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type ListPluginVersionsLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewListPluginVersionsLogic(ctx context.Context, svcCtx *svc.ServiceContext) *ListPluginVersionsLogic {
	return &ListPluginVersionsLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *ListPluginVersionsLogic) ListPluginVersions(req *types.PluginReq) (resp *types.PluginVersionsResp, err error) {
	u, e := actor(l.ctx)
	if e != nil {
		return nil, e
	}
	pid, e := id(req.PluginId)
	if e != nil {
		return nil, e
	}
	versions, e := l.svcCtx.Workbench.PluginVersions(l.ctx, u, pid)
	if e != nil {
		return nil, e
	}
	resp = &types.PluginVersionsResp{Items: []types.PluginVersionInfo{}}
	for _, version := range versions {
		permissions := []string{}
		if e := json.Unmarshal(version.Permissions, &permissions); e != nil {
			return nil, e
		}
		resp.Items = append(resp.Items, types.PluginVersionInfo{
			Version: version.Version, Hash: version.ContentHash, Permissions: permissions,
			CreatedAt: version.CreatedAt.UTC().Format(time.RFC3339), Withdrawn: version.Withdrawn,
		})
	}
	return resp, nil
}

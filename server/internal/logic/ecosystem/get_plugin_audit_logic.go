// Code scaffolded by goctl. Safe to edit.
package ecosystem

import (
	"context"
	"time"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type GetPluginAuditLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewGetPluginAuditLogic(ctx context.Context, svcCtx *svc.ServiceContext) *GetPluginAuditLogic {
	return &GetPluginAuditLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *GetPluginAuditLogic) GetPluginAudit(req *types.PluginReq) (resp *types.PluginAuditResp, err error) {
	u, e := actor(l.ctx)
	if e != nil {
		return nil, e
	}
	pid, e := id(req.PluginId)
	if e != nil {
		return nil, e
	}
	events, e := l.svcCtx.Workbench.PluginAudit(l.ctx, u, pid)
	if e != nil {
		return nil, e
	}
	resp = &types.PluginAuditResp{Items: []types.PluginAuditEvent{}}
	for _, event := range events {
		resp.Items = append(resp.Items, types.PluginAuditEvent{Id: event.ID.String(), Action: event.Action, Version: event.Version, ActorId: event.ActorID.String(), CreatedAt: event.CreatedAt.UTC().Format(time.RFC3339)})
	}
	return resp, nil
}

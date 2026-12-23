// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type GetMonitoringLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewGetMonitoringLogic(ctx context.Context, svcCtx *svc.ServiceContext) *GetMonitoringLogic {
	return &GetMonitoringLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *GetMonitoringLogic) GetMonitoring(req *types.MonitoringReq) (resp *types.MonitoringResp, err error) {
	id, e := owner(l.ctx)
	if e != nil {
		return nil, e
	}
	data, e := l.svcCtx.Workbench.Monitoring(l.ctx, id, req.Page, req.Status)
	if e != nil {
		return nil, e
	}
	return monitoringDTO(data)
}

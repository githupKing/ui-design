// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type GetMonitoringSummaryLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewGetMonitoringSummaryLogic(ctx context.Context, svcCtx *svc.ServiceContext) *GetMonitoringSummaryLogic {
	return &GetMonitoringSummaryLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *GetMonitoringSummaryLogic) GetMonitoringSummary() (resp *types.MonitoringSummary, err error) {
	id, e := owner(l.ctx)
	if e != nil {
		return nil, e
	}
	data, e := l.svcCtx.Workbench.MonitoringSummary(l.ctx, id)
	if e != nil {
		return nil, e
	}
	return &types.MonitoringSummary{Unacknowledged: data.Unacknowledged, Active: data.Active, Stale: data.Stale}, nil
}

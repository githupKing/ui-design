// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type AcknowledgeAlertLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewAcknowledgeAlertLogic(ctx context.Context, svcCtx *svc.ServiceContext) *AcknowledgeAlertLogic {
	return &AcknowledgeAlertLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *AcknowledgeAlertLogic) AcknowledgeAlert(req *types.AcknowledgeAlertReq) error {
	id, e := owner(l.ctx)
	if e != nil {
		return e
	}
	alert, e := identifier(req.AlertId)
	if e != nil {
		return e
	}
	return l.svcCtx.Workbench.AcknowledgeMonitoringAlert(l.ctx, id, alert, req.Note)
}

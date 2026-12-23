// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type ActivateTestPlanLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewActivateTestPlanLogic(ctx context.Context, svcCtx *svc.ServiceContext) *ActivateTestPlanLogic {
	return &ActivateTestPlanLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *ActivateTestPlanLogic) ActivateTestPlan(req *types.CreateOrderReq) (resp *types.BillingResp, err error) {
	user, err := owner(l.ctx)
	if err != nil {
		return nil, err
	}
	request, err := identifier(req.ClientRequestId)
	if err != nil {
		return nil, err
	}
	if err = l.svcCtx.Workbench.ActivateTestPlan(l.ctx, user, request, req.Plan, l.svcCtx.TestPlansEnabled()); err != nil {
		return nil, err
	}
	return NewGetBillingLogic(l.ctx, l.svcCtx).GetBilling()
}

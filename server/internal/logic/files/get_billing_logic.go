// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"example.com/design-workbench/server/internal/model"
	"time"

	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type GetBillingLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewGetBillingLogic(ctx context.Context, svcCtx *svc.ServiceContext) *GetBillingLogic {
	return &GetBillingLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *GetBillingLogic) GetBilling() (resp *types.BillingResp, err error) {
	user, e := owner(l.ctx)
	if e != nil {
		return nil, e
	}
	state, e := l.svcCtx.Workbench.Billing(l.ctx, user)
	if e != nil {
		return nil, e
	}
	plans := []types.PlanInfo{}
	for _, p := range model.Plans {
		plans = append(plans, types.PlanInfo{Id: p.ID, Name: p.Name, Amount: p.Amount, TeamLimit: p.TeamLimit})
	}
	orders := []types.OrderInfo{}
	for _, o := range state.Orders {
		orders = append(orders, *orderInfo(o))
	}
	expires := ""
	if !state.Subscription.ExpiresAt.IsZero() {
		expires = state.Subscription.ExpiresAt.UTC().Format(time.RFC3339)
	}
	canTest := l.svcCtx.TestPlansEnabled() && l.svcCtx.Workbench.CanManageBilling(user) && !state.Active && !state.TestPlanUsed && len(state.Orders) == 0
	return &types.BillingResp{Plans: plans, Plan: state.Subscription.Plan, ExpiresAt: expires, Active: state.Active, TeamLimit: state.TeamLimit, OwnedTeams: state.OwnedTeams, PaymentEnabled: l.svcCtx.Alipay != nil, CanActivateTestPlan: canTest, TestSubscription: state.TestSubscription, Orders: orders}, nil
}

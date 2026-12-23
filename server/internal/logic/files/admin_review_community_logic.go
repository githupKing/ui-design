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

type AdminReviewCommunityLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewAdminReviewCommunityLogic(ctx context.Context, svcCtx *svc.ServiceContext) *AdminReviewCommunityLogic {
	return &AdminReviewCommunityLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *AdminReviewCommunityLogic) AdminReviewCommunity(req *types.AdminCommunityReviewReq) (resp *types.CommunityInfo, err error) {
	admin, e := owner(l.ctx)
	if e != nil {
		return nil, e
	}
	id, e := identifier(req.ResourceId)
	if e != nil {
		return nil, e
	}
	sid, e := identifier(req.SubmissionId)
	if e != nil {
		return nil, e
	}
	p, e := l.svcCtx.Workbench.AdminReviewCommunity(l.ctx, admin, id, sid, req.Decision, req.Note)
	if e != nil {
		return nil, e
	}
	return catalog.Resource(p), nil
}

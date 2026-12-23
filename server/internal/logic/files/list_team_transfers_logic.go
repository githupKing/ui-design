// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type ListTeamTransfersLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewListTeamTransfersLogic(ctx context.Context, svcCtx *svc.ServiceContext) *ListTeamTransfersLogic {
	return &ListTeamTransfersLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *ListTeamTransfersLogic) ListTeamTransfers() (resp *types.TeamTransfersResp, err error) {
	id, e := owner(l.ctx)
	if e != nil {
		return nil, e
	}
	items, e := l.svcCtx.Workbench.TeamTransfers(l.ctx, id)
	if e != nil {
		return nil, e
	}
	out := &types.TeamTransfersResp{Items: []types.TeamTransferInfo{}}
	for _, item := range items {
		out.Items = append(out.Items, *transferInfo(item))
	}
	return out, nil
}

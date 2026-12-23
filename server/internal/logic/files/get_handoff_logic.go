// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type GetHandoffLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewGetHandoffLogic(ctx context.Context, svcCtx *svc.ServiceContext) *GetHandoffLogic {
	return &GetHandoffLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *GetHandoffLogic) GetHandoff(req *types.FileIdReq) (resp *types.HandoffResp, err error) {
	user, err := owner(l.ctx)
	if err != nil {
		return nil, err
	}
	id, err := identifier(req.FileId)
	if err != nil {
		return nil, err
	}
	rows, version, err := l.svcCtx.Workbench.Handoffs(l.ctx, user, id)
	if err != nil {
		return nil, err
	}
	items := []types.HandoffState{}
	for _, row := range rows {
		items = append(items, types.HandoffState{NodeId: row.NodeID, Changed: row.Changed, BaselineVersion: row.BaselineVersion, SeenVersion: row.SeenVersion, BaselineAvailable: row.BaselineAvailable})
	}
	return &types.HandoffResp{Items: items, Version: version}, nil
}

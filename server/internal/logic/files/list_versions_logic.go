// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
	"time"
)

type ListVersionsLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewListVersionsLogic(ctx context.Context, svcCtx *svc.ServiceContext) *ListVersionsLogic {
	return &ListVersionsLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *ListVersionsLogic) ListVersions(req *types.FileIdReq) (resp *types.VersionsResp, err error) {
	user, err := owner(l.ctx)
	if err != nil {
		return nil, err
	}
	id, err := identifier(req.FileId)
	if err != nil {
		return nil, err
	}
	items, err := l.svcCtx.Workbench.Versions(l.ctx, user, id)
	if err != nil {
		return nil, err
	}
	out := []types.VersionInfo{}
	for _, v := range items {
		out = append(out, types.VersionInfo{Version: v.Version, Name: v.Name, Label: v.Label, Actor: v.Actor, CreatedAt: v.CreatedAt.UTC().Format(time.RFC3339Nano)})
	}
	return &types.VersionsResp{Items: out}, nil
}

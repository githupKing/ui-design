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

type ListSharesLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewListSharesLogic(ctx context.Context, svcCtx *svc.ServiceContext) *ListSharesLogic {
	return &ListSharesLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *ListSharesLogic) ListShares(req *types.FileIdReq) (resp *types.ListSharesResp, err error) {
	id, err := owner(l.ctx)
	if err != nil {
		return nil, err
	}
	fileID, err := identifier(req.FileId)
	if err != nil {
		return nil, err
	}
	items, err := l.svcCtx.Workbench.Shares(l.ctx, id, fileID)
	if err != nil {
		return nil, err
	}
	resp = &types.ListSharesResp{Items: []types.ShareInfo{}}
	for _, s := range items {
		resp.Items = append(resp.Items, types.ShareInfo{DisableCopy: s.DisableCopy, DisableDownload: s.DisableDownload, ReleaseVersion: s.ReleaseVersion, RootId: s.RootID, RootName: s.RootName, Note: s.Note, Id: s.ID.String(), CreatedAt: s.CreatedAt.Format(time.RFC3339), ExpiresAt: s.ExpiresAt.Format(time.RFC3339), Revoked: s.RevokedAt != nil})
	}
	return resp, nil
}

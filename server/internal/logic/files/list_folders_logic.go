// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type ListFoldersLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewListFoldersLogic(ctx context.Context, svcCtx *svc.ServiceContext) *ListFoldersLogic {
	return &ListFoldersLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *ListFoldersLogic) ListFolders() (resp *types.ListFoldersResp, err error) {
	user, err := owner(l.ctx)
	if err != nil {
		return nil, err
	}
	items, err := l.svcCtx.Workbench.Folders(l.ctx, user)
	if err != nil {
		return nil, err
	}
	out := []types.FolderInfo{}
	for _, f := range items {
		out = append(out, *folderInfo(f))
	}
	return &types.ListFoldersResp{Items: out}, nil
}

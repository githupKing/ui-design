// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type RenameFolderLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewRenameFolderLogic(ctx context.Context, svcCtx *svc.ServiceContext) *RenameFolderLogic {
	return &RenameFolderLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *RenameFolderLogic) RenameFolder(req *types.RenameFolderReq) (resp *types.FolderInfo, err error) {
	user, err := owner(l.ctx)
	if err != nil {
		return nil, err
	}
	id, err := identifier(req.FolderId)
	if err != nil {
		return nil, err
	}
	name, err := fileName(req.Name)
	if err != nil {
		return nil, err
	}
	f, err := l.svcCtx.Workbench.RenameFolder(l.ctx, user, id, name)
	if err != nil {
		return nil, err
	}
	return folderInfo(f), nil
}

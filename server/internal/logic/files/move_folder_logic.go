// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type MoveFolderLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewMoveFolderLogic(ctx context.Context, svcCtx *svc.ServiceContext) *MoveFolderLogic {
	return &MoveFolderLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *MoveFolderLogic) MoveFolder(req *types.MoveFolderReq) (resp *types.FolderInfo, err error) {
	user, err := owner(l.ctx)
	if err != nil {
		return nil, err
	}
	id, err := identifier(req.FolderId)
	if err != nil {
		return nil, err
	}
	parent, err := optionalID(req.ParentId)
	if err != nil {
		return nil, err
	}
	f, err := l.svcCtx.Workbench.MoveFolder(l.ctx, user, id, parent)
	if err != nil {
		return nil, err
	}
	return folderInfo(f), nil
}

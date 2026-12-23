// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type DeleteFolderLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewDeleteFolderLogic(ctx context.Context, svcCtx *svc.ServiceContext) *DeleteFolderLogic {
	return &DeleteFolderLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *DeleteFolderLogic) DeleteFolder(req *types.FolderIdReq) error {
	user, err := owner(l.ctx)
	if err != nil {
		return err
	}
	id, err := identifier(req.FolderId)
	if err != nil {
		return err
	}
	return l.svcCtx.Workbench.DeleteFolder(l.ctx, user, id)
}

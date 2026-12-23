// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type MoveFileLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewMoveFileLogic(ctx context.Context, svcCtx *svc.ServiceContext) *MoveFileLogic {
	return &MoveFileLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *MoveFileLogic) MoveFile(req *types.MoveFileReq) error {
	user, err := owner(l.ctx)
	if err != nil {
		return err
	}
	id, err := identifier(req.FileId)
	if err != nil {
		return err
	}
	folder, err := optionalID(req.FolderId)
	if err != nil {
		return err
	}
	return l.svcCtx.Workbench.MoveFile(l.ctx, user, id, folder)
}

// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type DeleteFileLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewDeleteFileLogic(ctx context.Context, svcCtx *svc.ServiceContext) *DeleteFileLogic {
	return &DeleteFileLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *DeleteFileLogic) DeleteFile(req *types.FileIdReq) error {
	id, err := owner(l.ctx)
	if err != nil {
		return err
	}
	fileID, err := identifier(req.FileId)
	if err != nil {
		return err
	}
	return l.svcCtx.Workbench.Delete(l.ctx, id, fileID)
}

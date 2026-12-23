// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type RenameFileLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewRenameFileLogic(ctx context.Context, svcCtx *svc.ServiceContext) *RenameFileLogic {
	return &RenameFileLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *RenameFileLogic) RenameFile(req *types.RenameFileReq) (resp *types.FileInfo, err error) {
	id, err := owner(l.ctx)
	if err != nil {
		return nil, err
	}
	fileID, err := identifier(req.FileId)
	if err != nil {
		return nil, err
	}
	name, err := fileName(req.Name)
	if err != nil {
		return nil, err
	}
	file, err := l.svcCtx.Workbench.Rename(l.ctx, id, fileID, name)
	if err != nil {
		return nil, err
	}
	return info(file), nil
}

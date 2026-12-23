// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type CreateFolderLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewCreateFolderLogic(ctx context.Context, svcCtx *svc.ServiceContext) *CreateFolderLogic {
	return &CreateFolderLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *CreateFolderLogic) CreateFolder(req *types.CreateFolderReq) (resp *types.FolderInfo, err error) {
	user, err := owner(l.ctx)
	if err != nil {
		return nil, err
	}
	name, err := fileName(req.Name)
	if err != nil {
		return nil, err
	}
	parent, err := optionalID(req.ParentId)
	if err != nil {
		return nil, err
	}
	f, err := l.svcCtx.Workbench.CreateFolder(l.ctx, user, parent, name)
	if err != nil {
		return nil, err
	}
	return folderInfo(f), nil
}

// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type RestoreFileLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewRestoreFileLogic(ctx context.Context, svcCtx *svc.ServiceContext) *RestoreFileLogic {
	return &RestoreFileLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *RestoreFileLogic) RestoreFile(req *types.FileIdReq) error {
	user, err := owner(l.ctx)
	if err != nil {
		return err
	}
	id, err := identifier(req.FileId)
	if err != nil {
		return err
	}
	return l.svcCtx.Workbench.RestoreFile(l.ctx, user, id)
}

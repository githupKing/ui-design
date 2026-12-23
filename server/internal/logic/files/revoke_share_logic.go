// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type RevokeShareLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewRevokeShareLogic(ctx context.Context, svcCtx *svc.ServiceContext) *RevokeShareLogic {
	return &RevokeShareLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *RevokeShareLogic) RevokeShare(req *types.RevokeShareReq) error {
	id, err := owner(l.ctx)
	if err != nil {
		return err
	}
	fileID, err := identifier(req.FileId)
	if err != nil {
		return err
	}
	shareID, err := identifier(req.ShareId)
	if err != nil {
		return err
	}
	return l.svcCtx.Workbench.RevokeShare(l.ctx, id, fileID, shareID)
}

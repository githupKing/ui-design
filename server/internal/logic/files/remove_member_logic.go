// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type RemoveMemberLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewRemoveMemberLogic(ctx context.Context, svcCtx *svc.ServiceContext) *RemoveMemberLogic {
	return &RemoveMemberLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *RemoveMemberLogic) RemoveMember(req *types.RemoveMemberReq) error {
	id, err := owner(l.ctx)
	if err != nil {
		return err
	}
	file, err := identifier(req.FileId)
	if err != nil {
		return err
	}
	user, err := identifier(req.UserId)
	if err != nil {
		return err
	}
	return l.svcCtx.Workbench.RemoveMember(l.ctx, id, file, user)
}

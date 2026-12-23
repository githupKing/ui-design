// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type AddMemberLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewAddMemberLogic(ctx context.Context, svcCtx *svc.ServiceContext) *AddMemberLogic {
	return &AddMemberLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *AddMemberLogic) AddMember(req *types.AddMemberReq) error {
	id, err := owner(l.ctx)
	if err != nil {
		return err
	}
	file, err := identifier(req.FileId)
	if err != nil {
		return err
	}
	return l.svcCtx.Workbench.AddMember(l.ctx, id, file, accountIdentifier(req.Account, req.Email), req.Role)
}

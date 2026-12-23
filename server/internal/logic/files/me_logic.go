// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type MeLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewMeLogic(ctx context.Context, svcCtx *svc.ServiceContext) *MeLogic {
	return &MeLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *MeLogic) Me() (resp *types.UserInfo, err error) {
	id, err := owner(l.ctx)
	if err != nil {
		return nil, err
	}
	user, err := l.svcCtx.Workbench.User(l.ctx, id)
	if err != nil {
		return nil, err
	}
	return &types.UserInfo{Id: user.ID.String(), Email: user.Email, DisplayName: user.DisplayName}, nil
}

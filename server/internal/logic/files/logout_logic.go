// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"
	"example.com/design-workbench/server/internal/middleware"

	"example.com/design-workbench/server/internal/domain"
	"example.com/design-workbench/server/internal/svc"
	"github.com/zeromicro/go-zero/core/logx"
)

type LogoutLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewLogoutLogic(ctx context.Context, svcCtx *svc.ServiceContext) *LogoutLogic {
	return &LogoutLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *LogoutLogic) Logout() error {
	id, err := owner(l.ctx)
	if err != nil {
		return err
	}
	session, err := identifier(middleware.SessionID(l.ctx))
	if err != nil {
		return domain.AuthRequired()
	}
	return l.svcCtx.Workbench.RevokeSession(l.ctx, id, session)
}

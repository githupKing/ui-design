// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type UpdateEmailSettingsLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewUpdateEmailSettingsLogic(ctx context.Context, svcCtx *svc.ServiceContext) *UpdateEmailSettingsLogic {
	return &UpdateEmailSettingsLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *UpdateEmailSettingsLogic) UpdateEmailSettings(req *types.EmailSettingsReq) error {
	id, err := owner(l.ctx)
	if err != nil {
		return err
	}
	return l.svcCtx.Workbench.EmailNotifications(l.ctx, id, req.Notifications)
}

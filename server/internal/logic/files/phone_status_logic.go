// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"example.com/design-workbench/server/internal/model"

	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type PhoneStatusLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewPhoneStatusLogic(ctx context.Context, svcCtx *svc.ServiceContext) *PhoneStatusLogic {
	return &PhoneStatusLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *PhoneStatusLogic) PhoneStatus() (resp *types.PhoneStatusResp, err error) {
	id, e := owner(l.ctx)
	if e != nil {
		return nil, e
	}
	user, e := l.svcCtx.Workbench.User(l.ctx, id)
	if e != nil {
		return nil, e
	}
	mode := "disabled"
	if l.svcCtx.SMS != nil {
		mode = l.svcCtx.Config.SMS.Mode
	}
	return &types.PhoneStatusResp{PhoneMasked: model.MaskedPhone(user.Phone), HasPassword: user.PasswordHash != "", HasEmail: user.Email != "", SmsMode: mode}, nil
}

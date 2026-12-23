// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"example.com/design-workbench/server/internal/domain"
	"github.com/zeromicro/go-zero/core/logx"
)

type ChangePhoneLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewChangePhoneLogic(ctx context.Context, svcCtx *svc.ServiceContext) *ChangePhoneLogic {
	return &ChangePhoneLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *ChangePhoneLogic) ChangePhone(req *types.ChangePhoneReq) error {
	id, e := owner(l.ctx)
	if e != nil {
		return e
	}
	if l.svcCtx.SMS == nil {
		return &domain.Error{Status: 503, Code: "SMS_UNAVAILABLE", Message: "短信服务暂未启用"}
	}
	oldID, e := identifier(req.OldChallengeId)
	if e != nil {
		return e
	}
	newID, e := identifier(req.NewChallengeId)
	if e != nil {
		return e
	}
	return l.svcCtx.Workbench.ChangePhone(l.ctx, id, req.Phone, oldID, newID, req.OldCode, req.NewCode, l.svcCtx.Config.Auth.AccessSecret)
}

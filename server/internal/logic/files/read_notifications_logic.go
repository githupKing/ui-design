// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"
	"github.com/google/uuid"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type ReadNotificationsLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewReadNotificationsLogic(ctx context.Context, svcCtx *svc.ServiceContext) *ReadNotificationsLogic {
	return &ReadNotificationsLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *ReadNotificationsLogic) ReadNotifications(req *types.ReadNotificationsReq) error {
	id, err := owner(l.ctx)
	if err != nil {
		return err
	}
	ids := []uuid.UUID{}
	for _, v := range req.Ids {
		value, err := identifier(v)
		if err != nil {
			return err
		}
		ids = append(ids, value)
	}
	return l.svcCtx.Workbench.ReadNotifications(l.ctx, id, ids)
}

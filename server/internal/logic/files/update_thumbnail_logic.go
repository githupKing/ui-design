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

type UpdateThumbnailLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewUpdateThumbnailLogic(ctx context.Context, svcCtx *svc.ServiceContext) *UpdateThumbnailLogic {
	return &UpdateThumbnailLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *UpdateThumbnailLogic) UpdateThumbnail(req *types.ThumbnailReq) error {
	user, err := owner(l.ctx)
	if err != nil {
		return err
	}
	id, err := identifier(req.FileId)
	if err != nil {
		return err
	}
	if req.Version < 1 {
		return domain.Invalid("版本无效")
	}
	if err = checkThumbnail(req.Data); err != nil {
		return err
	}
	return l.svcCtx.Workbench.Thumbnail(l.ctx, user, id, req.Version, req.Data)
}

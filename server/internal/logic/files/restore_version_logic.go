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

type RestoreVersionLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewRestoreVersionLogic(ctx context.Context, svcCtx *svc.ServiceContext) *RestoreVersionLogic {
	return &RestoreVersionLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *RestoreVersionLogic) RestoreVersion(req *types.RestoreVersionReq) (resp *types.DocumentResp, err error) {
	user, err := owner(l.ctx)
	if err != nil {
		return nil, err
	}
	id, err := identifier(req.FileId)
	if err != nil {
		return nil, err
	}
	key, err := identifier(req.MutationId)
	if err != nil {
		return nil, err
	}
	if req.Version < 1 || req.BaseVersion < 1 {
		return nil, domain.Invalid("版本无效")
	}
	f, err := l.svcCtx.Workbench.RestoreVersion(l.ctx, user, id, req.Version, req.BaseVersion, key, l.svcCtx.SceneValidator)
	if err != nil {
		return nil, err
	}
	l.svcCtx.Realtime.Notify(id.String())
	publishRealtime(l.ctx, l.svcCtx, id.String())
	return document(f)
}

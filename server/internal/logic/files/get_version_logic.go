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

type GetVersionLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewGetVersionLogic(ctx context.Context, svcCtx *svc.ServiceContext) *GetVersionLogic {
	return &GetVersionLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *GetVersionLogic) GetVersion(req *types.VersionReq) (resp *types.DocumentResp, err error) {
	user, err := owner(l.ctx)
	if err != nil {
		return nil, err
	}
	id, err := identifier(req.FileId)
	if err != nil {
		return nil, err
	}
	if req.Version < 1 {
		return nil, domain.Invalid("版本无效")
	}
	f, err := l.svcCtx.Workbench.Version(l.ctx, user, id, req.Version)
	if err != nil {
		return nil, err
	}
	return document(f)
}

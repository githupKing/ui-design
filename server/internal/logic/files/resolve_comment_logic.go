// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type ResolveCommentLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewResolveCommentLogic(ctx context.Context, svcCtx *svc.ServiceContext) *ResolveCommentLogic {
	return &ResolveCommentLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *ResolveCommentLogic) ResolveComment(req *types.ResolveCommentReq) error {
	id, err := owner(l.ctx)
	if err != nil {
		return err
	}
	file, err := identifier(req.FileId)
	if err != nil {
		return err
	}
	thread, err := identifier(req.ThreadId)
	if err != nil {
		return err
	}
	return l.svcCtx.Workbench.ResolveComment(l.ctx, id, file, thread, req.Resolved)
}

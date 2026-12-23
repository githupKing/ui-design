// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type GetCommentThreadLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewGetCommentThreadLogic(ctx context.Context, svcCtx *svc.ServiceContext) *GetCommentThreadLogic {
	return &GetCommentThreadLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *GetCommentThreadLogic) GetCommentThread(req *types.CommentThreadReq) (resp *types.CommentThreadInfo, err error) {
	user, err := owner(l.ctx)
	if err != nil {
		return nil, err
	}
	file, err := identifier(req.FileId)
	if err != nil {
		return nil, err
	}
	thread, err := identifier(req.ThreadId)
	if err != nil {
		return nil, err
	}
	item, err := l.svcCtx.Workbench.CommentThread(l.ctx, user, file, thread)
	if err != nil {
		return nil, err
	}
	value := commentThreadInfo(item)
	return &value, nil
}

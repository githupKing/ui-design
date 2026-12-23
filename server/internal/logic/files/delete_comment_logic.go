// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type DeleteCommentLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewDeleteCommentLogic(ctx context.Context, svcCtx *svc.ServiceContext) *DeleteCommentLogic {
	return &DeleteCommentLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *DeleteCommentLogic) DeleteComment(req *types.DeleteCommentReq) error {
	id, err := owner(l.ctx)
	if err != nil {
		return err
	}
	file, err := identifier(req.FileId)
	if err != nil {
		return err
	}
	comment, err := identifier(req.CommentId)
	if err != nil {
		return err
	}
	return l.svcCtx.Workbench.DeleteComment(l.ctx, id, file, comment)
}

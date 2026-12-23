// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"
	"example.com/design-workbench/server/internal/model"
	"github.com/google/uuid"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type AddCommentLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewAddCommentLogic(ctx context.Context, svcCtx *svc.ServiceContext) *AddCommentLogic {
	return &AddCommentLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *AddCommentLogic) AddComment(req *types.AddCommentReq) error {
	id, err := owner(l.ctx)
	if err != nil {
		return err
	}
	file, err := identifier(req.FileId)
	if err != nil {
		return err
	}
	cid, err := identifier(req.Id)
	if err != nil {
		return err
	}
	thread, err := identifier(req.ThreadId)
	if err != nil {
		return err
	}
	mentions := []uuid.UUID{}
	for _, v := range req.Mentions {
		value, err := identifier(v)
		if err != nil {
			return err
		}
		mentions = append(mentions, value)
	}
	return l.svcCtx.Workbench.AddComment(l.ctx, id, file, model.CommentInput{ID: cid, ThreadID: thread, Content: req.Content, Mentions: mentions, PageID: req.PageId, NodeID: req.NodeId, X: req.X, Y: req.Y, AreaWidth: req.AreaWidth, AreaHeight: req.AreaHeight, Proofread: req.Proofread})
}

// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"
	"encoding/json"
	"time"

	"example.com/design-workbench/server/internal/model"
	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"example.com/design-workbench/server/internal/domain"
	"github.com/zeromicro/go-zero/core/logx"
)

type ListCommentsLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewListCommentsLogic(ctx context.Context, svcCtx *svc.ServiceContext) *ListCommentsLogic {
	return &ListCommentsLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *ListCommentsLogic) ListComments(req *types.CommentsReq) (resp *types.CommentsResp, err error) {
	id, err := owner(l.ctx)
	if err != nil {
		return nil, err
	}
	file, err := identifier(req.FileId)
	if err != nil {
		return nil, err
	}
	if req.Page < 1 || req.Page > 1000 {
		return nil, domain.Invalid("页码无效")
	}
	threads, total, err := l.svcCtx.Workbench.Comments(l.ctx, id, file, req.Resolved, req.Page, req.Proofread)
	if err != nil {
		return nil, err
	}
	items := []types.CommentThreadInfo{}
	for _, t := range threads {
		items = append(items, commentThreadInfo(t))
	}
	return &types.CommentsResp{Items: items, Total: total}, nil
}

func commentThreadInfo(t model.CommentThread) types.CommentThreadInfo {
	messages := []types.CommentInfo{}
	for _, m := range t.Messages {
		mentions := []string{}
		json.Unmarshal(m.Mentions, &mentions)
		messages = append(messages, types.CommentInfo{Id: m.ID.String(), AuthorId: m.AuthorID.String(), Author: m.Author, Content: m.Content, Mentions: mentions, CreatedAt: m.CreatedAt.Format(time.RFC3339Nano)})
	}
	return types.CommentThreadInfo{Id: t.ID.String(), AuthorId: t.AuthorID.String(), PageId: t.PageID, NodeId: t.NodeID, X: t.X, Y: t.Y, AreaWidth: t.AreaWidth, AreaHeight: t.AreaHeight, Proofread: t.Proofread, Resolved: t.Resolved, Messages: messages}
}

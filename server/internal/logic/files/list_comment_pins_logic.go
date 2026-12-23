// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type ListCommentPinsLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewListCommentPinsLogic(ctx context.Context, svcCtx *svc.ServiceContext) *ListCommentPinsLogic {
	return &ListCommentPinsLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *ListCommentPinsLogic) ListCommentPins(req *types.FileIdReq) (resp *types.CommentPinsResp, err error) {
	user, err := owner(l.ctx)
	if err != nil {
		return nil, err
	}
	file, err := identifier(req.FileId)
	if err != nil {
		return nil, err
	}
	pins, err := l.svcCtx.Workbench.CommentPins(l.ctx, user, file)
	if err != nil {
		return nil, err
	}
	items := []types.CommentPinInfo{}
	for _, p := range pins {
		items = append(items, types.CommentPinInfo{Id: p.ID.String(), PageId: p.PageID, NodeId: p.NodeID, X: p.X, Y: p.Y, AreaWidth: p.AreaWidth, AreaHeight: p.AreaHeight, Proofread: p.Proofread, Count: p.Count})
	}
	return &types.CommentPinsResp{Items: items}, nil
}

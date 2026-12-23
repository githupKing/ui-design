// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"
	"time"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"example.com/design-workbench/server/internal/domain"
	"github.com/zeromicro/go-zero/core/logx"
)

type ListNotificationsLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewListNotificationsLogic(ctx context.Context, svcCtx *svc.ServiceContext) *ListNotificationsLogic {
	return &ListNotificationsLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *ListNotificationsLogic) ListNotifications(req *types.NotificationsReq) (resp *types.NotificationsResp, err error) {
	id, err := owner(l.ctx)
	if err != nil {
		return nil, err
	}
	if req.Page < 1 || req.Page > 100000 {
		return nil, domain.Invalid("页码无效")
	}
	found, total, unread, err := l.svcCtx.Workbench.Notifications(l.ctx, id, req.Page)
	if err != nil {
		return nil, err
	}
	items := []types.NotificationInfo{}
	for _, n := range found {
		items = append(items, types.NotificationInfo{NodeId: n.NodeID, PageId: n.PageID, FromVersion: n.FromVersion, ToVersion: n.ToVersion, Id: n.ID.String(), FileId: n.FileID.String(), ThreadId: n.ThreadID.String(), FileName: n.FileName, Author: n.Author, Content: n.Content, Kind: n.Kind, Read: n.ReadAt != nil, CreatedAt: n.CreatedAt.Format(time.RFC3339Nano)})
	}
	return &types.NotificationsResp{Items: items, Total: total, Unread: unread}, nil
}

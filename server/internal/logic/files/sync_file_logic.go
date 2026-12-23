// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"encoding/json"
	"math"
	"time"

	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"example.com/design-workbench/server/internal/domain"
	"github.com/google/uuid"
	"github.com/zeromicro/go-zero/core/logx"
)

type SyncFileLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewSyncFileLogic(ctx context.Context, svcCtx *svc.ServiceContext) *SyncFileLogic {
	return &SyncFileLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *SyncFileLogic) SyncFile(req *types.SyncFileReq) (resp *syncFileResponse, err error) {
	return l.sync(req, 0)
}

// SyncFileWait holds an unchanged request for up to wait. Saves and operations
// notify the hub, so document changes no longer wait for the next poll tick.
func (l *SyncFileLogic) SyncFileWait(req *types.SyncFileReq, wait time.Duration) (resp *syncFileResponse, err error) {
	if wait < 0 {
		wait = 0
	}
	if wait > time.Second {
		wait = time.Second
	}
	return l.sync(req, wait)
}

func (l *SyncFileLogic) sync(req *types.SyncFileReq, wait time.Duration) (resp *syncFileResponse, err error) {
	id, err := owner(l.ctx)
	if err != nil {
		return nil, err
	}
	fileID, err := identifier(req.FileId)
	if err != nil {
		return nil, err
	}
	if _, err = identifier(req.ClientId); err != nil {
		return nil, err
	}
	if !domain.ValidView(req.ViewX, req.ViewY, req.Zoom) || len(req.PageId) > 80 || len(req.Selection) > 100 || math.Abs(req.X) > 10000000 || math.Abs(req.Y) > 10000000 {
		return nil, domain.Invalid("光标数据无效")
	}
	if !l.svcCtx.AuthLimit.Allow("sync:"+id.String(), 600, time.Minute) {
		return nil, &domain.Error{Status: 429, Code: "RATE_LIMITED", Message: "同步过于频繁，请稍后重试"}
	}
	result, err := l.snapshot(req, id, fileID)
	if err != nil {
		return nil, err
	}
	if wait <= 0 || result.Changed {
		return result, nil
	}
	waiter, cancel := l.svcCtx.Realtime.Wait(fileID.String(), req.ClientId)
	if waiter == nil {
		return result, nil
	}
	defer cancel()
	timer := time.NewTimer(wait)
	defer timer.Stop()
	select {
	case <-waiter:
	case <-timer.C:
	case <-l.ctx.Done():
		return result, nil
	}
	return l.snapshot(req, id, fileID)
}

func (l *SyncFileLogic) snapshot(req *types.SyncFileReq, id, fileID uuid.UUID) (*syncFileResponse, error) {
	state, err := l.svcCtx.Workbench.SyncState(l.ctx, id, fileID, req.Version, req.Delta)
	if err != nil {
		return nil, err
	}
	file, members := state.File, state.Members
	allowed := map[string]bool{}
	name := ""
	for _, m := range members {
		allowed[m.UserID.String()] = true
		if m.UserID == id {
			name = m.DisplayName
		}
	}
	peers, changed, err := l.svcCtx.Presence.Update(fileID.String(), domain.Presence{ClientID: req.ClientId, UserID: id.String(), DisplayName: name, PageID: req.PageId, X: req.X, Y: req.Y, Active: req.Active, Selection: req.Selection, ViewX: req.ViewX, ViewY: req.ViewY, Zoom: req.Zoom}, allowed)
	if err != nil {
		return nil, err
	}
	if changed {
		l.svcCtx.Realtime.NotifyExcept(fileID.String(), req.ClientId)
	}
	result := &syncFileResponse{SyncFileResp: types.SyncFileResp{Version: file.CurrentVersion, Name: file.Name, Role: file.Role, Changed: file.CurrentVersion != req.Version, Delta: state.Delta, BaseVersion: state.BaseVersion, Changes: []types.SceneChange{}, Peers: []types.Presence{}}, Scene: json.RawMessage(`{}`)}
	for _, c := range state.Changes {
		result.Changes = append(result.Changes, types.SceneChange{Path: c.Path, HadBefore: c.HadBefore, Before: c.Before, HasAfter: c.HasAfter, After: c.After})
	}
	if result.Changed && !result.Delta {
		result.Scene = file.Scene
	}
	for _, p := range peers {
		result.Peers = append(result.Peers, types.Presence{ClientId: p.ClientID, UserId: p.UserID, DisplayName: p.DisplayName, PageId: p.PageID, X: p.X, Y: p.Y, Active: p.Active, Selection: p.Selection, ViewX: p.ViewX, ViewY: p.ViewY, Zoom: p.Zoom})
	}
	return result, nil
}

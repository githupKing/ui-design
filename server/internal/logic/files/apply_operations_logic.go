// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"encoding/json"
	"example.com/design-workbench/server/internal/model"
	"time"

	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"example.com/design-workbench/server/internal/domain"
	"github.com/zeromicro/go-zero/core/logx"
)

type ApplyOperationsLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewApplyOperationsLogic(ctx context.Context, svcCtx *svc.ServiceContext) *ApplyOperationsLogic {
	return &ApplyOperationsLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *ApplyOperationsLogic) ApplyOperations(req *types.ApplyOperationsReq) (resp *operationsResponse, err error) {
	id, err := owner(l.ctx)
	if err != nil {
		return nil, err
	}
	file, err := identifier(req.FileId)
	if err != nil {
		return nil, err
	}
	mutation, err := identifier(req.MutationId)
	if err != nil {
		return nil, err
	}
	if !l.svcCtx.AuthLimit.Allow("operations:"+id.String(), 120, time.Minute) {
		return nil, &domain.Error{Status: 429, Code: "RATE_LIMITED", Message: "修改过于频繁，请稍后重试"}
	}
	changes := make([]domain.SceneChange, 0, len(req.Changes))
	for _, c := range req.Changes {
		changes = append(changes, domain.SceneChange{Path: c.Path, HadBefore: c.HadBefore, Before: c.Before, HasAfter: c.HasAfter, After: c.After})
	}
	state, committed, err := l.svcCtx.Workbench.OperationsState(l.ctx, model.OperationsInput{UserID: id, FileID: file, MutationID: mutation, BaseVersion: req.BaseVersion, Changes: changes}, l.svcCtx.SceneValidator, req.Delta)
	if err != nil {
		return nil, err
	}
	l.svcCtx.Realtime.Notify(file.String())
	publishRealtime(l.ctx, l.svcCtx, file.String())
	result := &operationsResponse{ApplyOperationsResp: types.ApplyOperationsResp{Version: state.File.CurrentVersion, CommittedVersion: committed, Delta: state.Delta, BaseVersion: state.BaseVersion, Changes: []types.SceneChange{}}, Scene: state.File.Scene}
	if state.Delta {
		result.Scene = json.RawMessage(`{}`)
	}
	for _, c := range state.Changes {
		result.Changes = append(result.Changes, types.SceneChange{Path: c.Path, HadBefore: c.HadBefore, Before: c.Before, HasAfter: c.HasAfter, After: c.After})
	}
	return result, nil
}

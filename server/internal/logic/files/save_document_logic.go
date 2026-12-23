// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"
	"encoding/json"
	"example.com/design-workbench/server/internal/model"
	"time"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"example.com/design-workbench/server/internal/domain"
	"github.com/zeromicro/go-zero/core/logx"
)

type SaveDocumentLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewSaveDocumentLogic(ctx context.Context, svcCtx *svc.ServiceContext) *SaveDocumentLogic {
	return &SaveDocumentLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *SaveDocumentLogic) SaveDocument(req *types.SaveDocumentReq) (resp *types.SaveDocumentResp, err error) {
	id, err := owner(l.ctx)
	if err != nil {
		return nil, err
	}
	fileID, err := identifier(req.FileId)
	if err != nil {
		return nil, err
	}
	mutation, err := identifier(req.MutationId)
	if err != nil {
		return nil, err
	}
	if req.BaseVersion < 1 || req.BaseVersion > 9007199254740991 {
		return nil, domain.Invalid("文档版本无效")
	}
	scene, err := json.Marshal(req.Scene)
	if err != nil {
		return nil, domain.Invalid("文档格式无效")
	}
	if err = l.svcCtx.SceneValidator.ValidateStructure(scene); err != nil {
		return nil, err
	}
	var graph struct {
		Nodes map[string]struct {
			AssetID string `json:"assetId"`
		} `json:"nodes"`
	}
	if err = json.Unmarshal(scene, &graph); err != nil {
		return nil, err
	}
	seen := map[string]bool{}
	assets := []string{}
	for _, n := range graph.Nodes {
		if n.AssetID != "" && !seen[n.AssetID] {
			seen[n.AssetID] = true
			assets = append(assets, n.AssetID)
		}
	}
	receipt, err := l.svcCtx.Workbench.Save(l.ctx, model.SaveInput{OwnerID: id, FileID: fileID, MutationID: mutation, BaseVersion: req.BaseVersion, Scene: scene, Assets: assets})
	if err != nil {
		return nil, err
	}
	l.svcCtx.Realtime.Notify(fileID.String())
	publishRealtime(l.ctx, l.svcCtx, fileID.String())
	return &types.SaveDocumentResp{FileId: fileID.String(), MutationId: mutation.String(), Version: receipt.ResultVersion, SavedAt: receipt.SavedAt.UTC().Format(time.RFC3339Nano)}, nil
}

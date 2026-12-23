// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package share

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"encoding/json"
	"example.com/design-workbench/server/internal/domain"
	"github.com/google/uuid"
	"github.com/zeromicro/go-zero/core/logx"
	"time"
)

type GetShareDocumentLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewGetShareDocumentLogic(ctx context.Context, svcCtx *svc.ServiceContext) *GetShareDocumentLogic {
	return &GetShareDocumentLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *GetShareDocumentLogic) GetShareDocument(req *types.ShareReadReq) (resp *types.DocumentResp, err error) {
	id, err := uuid.Parse(req.ShareId)
	if err != nil {
		return nil, domain.ShareUnavailable()
	}
	file, access, err := l.svcCtx.Workbench.ShareDocument(l.ctx, id, domain.ShareHash(l.ctx))
	if err != nil {
		return nil, err
	}
	var scene map[string]interface{}
	if err = json.Unmarshal(file.Scene, &scene); err != nil {
		return nil, err
	}
	return &types.DocumentResp{DisableCopy: access.DisableCopy, DisableDownload: access.DisableDownload, FileId: file.ID.String(), Name: file.Name, Version: file.CurrentVersion, Scene: scene, SavedAt: file.UpdatedAt.UTC().Format(time.RFC3339Nano)}, nil
}

// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package share

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"example.com/design-workbench/server/internal/domain"
	"github.com/google/uuid"
	"github.com/zeromicro/go-zero/core/logx"
	"time"
)

type GetShareManifestLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewGetShareManifestLogic(ctx context.Context, svcCtx *svc.ServiceContext) *GetShareManifestLogic {
	return &GetShareManifestLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *GetShareManifestLogic) GetShareManifest(req *types.ShareReadReq) (resp *types.ManifestResp, err error) {
	id, err := uuid.Parse(req.ShareId)
	if err != nil {
		return nil, domain.ShareUnavailable()
	}
	file, info, err := l.svcCtx.Workbench.ShareManifest(l.ctx, id, domain.ShareHash(l.ctx))
	if err != nil {
		return nil, err
	}
	resp = &types.ManifestResp{DisableCopy: info.DisableCopy, DisableDownload: info.DisableDownload, Fixed: info.Fixed, FileId: file.ID.String(), Name: file.Name, Version: file.CurrentVersion, CanInspect: true, UpdatedAt: file.UpdatedAt.UTC().Format(time.RFC3339Nano)}
	if info.Fixed {
		resp.ReleaseNote, resp.ReleaseArea = info.Note, info.RootName
		resp.ReleaseExpiresAt = info.ExpiresAt.UTC().Format(time.RFC3339)
	}
	return resp, nil
}

package media

import (
	"example.com/design-workbench/server/internal/domain"
	"example.com/design-workbench/server/internal/middleware"
	"example.com/design-workbench/server/internal/model"
	"example.com/design-workbench/server/internal/types"
	"github.com/google/uuid"
)

type AssetStream = domain.AssetStream

func (l *ReadAssetLogic) Open(req *types.ReadAssetReq) (*AssetStream, error) {
	file, err := uuid.Parse(req.FileId)
	if err != nil {
		return nil, domain.NotFound()
	}
	id, err := uuid.Parse(req.AssetId)
	if err != nil {
		return nil, domain.NotFound()
	}
	var asset model.FileAsset
	if len(domain.ShareHash(l.ctx)) > 0 {
		shareID, parseErr := uuid.Parse(req.ShareId)
		if parseErr != nil {
			return nil, domain.ShareUnavailable()
		}
		asset, err = l.svcCtx.Workbench.SharedAsset(l.ctx, shareID, file, id, domain.ShareHash(l.ctx))
	} else {
		owner, parseErr := uuid.Parse(middleware.OwnerID(l.ctx))
		if parseErr != nil {
			return nil, domain.AuthRequired()
		}
		asset, err = l.svcCtx.Workbench.Asset(l.ctx, owner, file, id)
	}
	if err != nil {
		return nil, err
	}
	if asset.State != "ready" {
		return nil, domain.NotFound()
	}
	if l.svcCtx.Storage == nil {
		return nil, domain.DependencyUnavailable(nil)
	}
	stream, err := l.svcCtx.Storage.Open(l.ctx, asset.ObjectKey)
	if err != nil {
		return nil, domain.DependencyUnavailable(nil)
	}
	stream.ContentType = asset.ContentType
	return stream, nil
}

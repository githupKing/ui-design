package files

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"example.com/design-workbench/server/internal/domain"
	"example.com/design-workbench/server/internal/model"
	"example.com/design-workbench/server/internal/types"
	"github.com/google/uuid"
	_ "golang.org/x/image/webp"
	"image"
	_ "image/jpeg"
	_ "image/png"
	"io"
	"net/http"
	"time"
)

func assetInfo(a model.FileAsset) *types.AssetInfo {
	result := &types.AssetInfo{AssetId: a.ID.String(), ContentType: a.ContentType, Size: a.ExpectedSize, Sha256: hex.EncodeToString(a.ExpectedSHA256), State: a.State}
	if a.Width != nil {
		result.Width = *a.Width
	}
	if a.Height != nil {
		result.Height = *a.Height
	}
	return result
}
func (l *InitAssetLogic) init(req *types.InitAssetReq) (*types.InitAssetResp, error) {
	ownerID, err := owner(l.ctx)
	if err != nil {
		return nil, err
	}
	fileID, err := identifier(req.FileId)
	if err != nil {
		return nil, err
	}
	if l.svcCtx.Storage == nil {
		return nil, domain.DependencyUnavailable(map[string]string{"storage": "disabled"})
	}
	if req.Size < 1 || req.Size > l.svcCtx.Config.Storage.MaxImageBytes {
		return nil, domain.Invalid("图片不能超过 5 MiB")
	}
	if req.ContentType != "image/png" && req.ContentType != "image/jpeg" && req.ContentType != "image/webp" {
		return nil, domain.Invalid("仅支持 PNG、JPEG 或 WebP 图片")
	}
	checksum, err := hex.DecodeString(req.Sha256)
	if err != nil || len(checksum) != 32 {
		return nil, domain.Invalid("图片校验值无效")
	}
	assetID := uuid.New()
	asset := model.FileAsset{ID: assetID, FileID: fileID, UploadObjectKey: "pending/" + fileID.String() + "/" + assetID.String(), ObjectKey: "ready/" + fileID.String() + "/" + assetID.String(), ContentType: req.ContentType, ExpectedSize: req.Size, ExpectedSHA256: checksum, State: "pending"}
	if err = l.svcCtx.Workbench.InitAsset(l.ctx, ownerID, &asset); err != nil {
		return nil, err
	}
	ttl := time.Duration(l.svcCtx.Config.Storage.UploadTTLSeconds) * time.Second
	url, err := l.svcCtx.Storage.PresignUpload(l.ctx, asset.UploadObjectKey, ttl)
	if err != nil {
		return nil, domain.DependencyUnavailable(nil)
	}
	return &types.InitAssetResp{AssetId: assetID.String(), UploadUrl: url.String(), Headers: map[string]string{"Content-Type": req.ContentType}, ExpiresAt: time.Now().UTC().Add(ttl).Format(time.RFC3339)}, nil
}
func (l *CompleteAssetLogic) complete(req *types.AssetIdReq) (*types.AssetInfo, error) {
	ownerID, err := owner(l.ctx)
	if err != nil {
		return nil, err
	}
	fileID, err := identifier(req.FileId)
	if err != nil {
		return nil, err
	}
	assetID, err := identifier(req.AssetId)
	if err != nil {
		return nil, err
	}
	asset, err := l.svcCtx.Workbench.Asset(l.ctx, ownerID, fileID, assetID)
	if err != nil {
		return nil, err
	}
	if asset.State == "ready" {
		return assetInfo(asset), nil
	}
	if asset.State != "pending" {
		return nil, domain.Invalid("图片校验失败，请重新上传")
	}
	// GC waits a further day before retiring metadata, beyond the request deadline.
	if time.Since(asset.CreatedAt) > 24*time.Hour {
		return nil, domain.Invalid("图片上传已过期，请重新上传")
	}
	select {
	case l.svcCtx.ImageSlots <- struct{}{}:
		defer func() { <-l.svcCtx.ImageSlots }()
	default:
		return nil, domain.DependencyUnavailable(nil)
	}
	if l.svcCtx.Storage == nil {
		return nil, domain.DependencyUnavailable(nil)
	}
	stream, err := l.svcCtx.Storage.Open(l.ctx, asset.UploadObjectKey)
	if err != nil {
		return nil, domain.DependencyUnavailable(nil)
	}
	defer stream.Body.Close()
	data, err := io.ReadAll(io.LimitReader(stream.Body, l.svcCtx.Config.Storage.MaxImageBytes+1))
	if err != nil {
		return nil, err
	}
	invalid := func() (*types.AssetInfo, error) {
		if err := l.svcCtx.Workbench.FailAsset(l.ctx, assetID); err != nil {
			return nil, err
		}
		return nil, domain.Invalid("图片大小、格式或校验值不一致，请重新上传")
	}
	checksum := sha256.Sum256(data)
	if int64(len(data)) != asset.ExpectedSize || !bytes.Equal(checksum[:], asset.ExpectedSHA256) || http.DetectContentType(data) != asset.ContentType {
		return invalid()
	}
	config, _, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil || config.Width < 1 || config.Height < 1 || int64(config.Width)*int64(config.Height) > l.svcCtx.Config.Storage.MaxImagePixels {
		return invalid()
	}
	if _, _, err = image.Decode(bytes.NewReader(data)); err != nil {
		return invalid()
	}
	// Publish the exact verified bytes, never re-read an overwriteable upload object.
	if err = l.svcCtx.Storage.Put(l.ctx, asset.ObjectKey, bytes.NewReader(data), int64(len(data)), asset.ContentType); err != nil {
		return nil, domain.DependencyUnavailable(nil)
	}
	size := int64(len(data))
	asset.ActualSize = &size
	asset.ActualSHA256 = checksum[:]
	asset.Width = &config.Width
	asset.Height = &config.Height
	asset, err = l.svcCtx.Workbench.ReadyAsset(l.ctx, ownerID, asset)
	if err != nil {
		return nil, err
	}
	return assetInfo(asset), nil
}

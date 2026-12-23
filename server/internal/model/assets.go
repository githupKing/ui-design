package model

import (
	"context"
	"errors"
	"example.com/design-workbench/server/internal/domain"
	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"time"
)

func (r *Workbench) InitAsset(ctx context.Context, owner uuid.UUID, asset *FileAsset) error {
	return r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if _, err := accessibleFile(tx, owner, asset.FileID, true, true); err != nil {
			return err
		}
		return tx.Create(asset).Error
	})
}
func (r *Workbench) Asset(ctx context.Context, owner, fileID, assetID uuid.UUID) (FileAsset, error) {
	var asset FileAsset
	db := r.DB.WithContext(ctx)
	if _, err := accessibleFile(db, owner, fileID, false, false); err != nil {
		if e := libraryAssetAccess(db, owner, fileID, assetID); e != nil {
			if e = communityAssetAccess(db, owner, fileID, assetID); e != nil {
				return asset, err
			}
		}
	}
	err := db.Where("id = ? AND file_id = ?", assetID, fileID).First(&asset).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return asset, domain.NotFound()
	}
	return asset, err
}
func (r *Workbench) FailAsset(ctx context.Context, id uuid.UUID) error {
	return r.DB.WithContext(ctx).Model(&FileAsset{}).Where("id = ? AND state = 'pending'", id).Update("state", "failed").Error
}
func (r *Workbench) ReadyAsset(ctx context.Context, owner uuid.UUID, verified FileAsset) (FileAsset, error) {
	var asset FileAsset
	err := r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if _, err := accessibleFile(tx, owner, verified.FileID, true, true); err != nil {
			return err
		}
		if err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("id = ? AND file_id = ?", verified.ID, verified.FileID).First(&asset).Error; err != nil {
			return err
		}
		if asset.State == "ready" {
			return nil
		}
		if asset.State != "pending" {
			return domain.Invalid("图片校验失败，请重新上传")
		}
		now := time.Now().UTC()
		verified.State = "ready"
		verified.ReadyAt = &now
		if err := tx.Model(&asset).Updates(map[string]any{"state": "ready", "actual_size": verified.ActualSize, "actual_sha256": verified.ActualSHA256, "width": verified.Width, "height": verified.Height, "ready_at": now}).Error; err != nil {
			return err
		}
		asset = verified
		return nil
	})
	return asset, err
}

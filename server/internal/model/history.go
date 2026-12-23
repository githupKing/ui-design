package model

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"example.com/design-workbench/server/internal/domain"
	"github.com/google/uuid"
	"gorm.io/gorm"
	"time"
)

type FileVersion struct {
	FileID    uuid.UUID `gorm:"type:uuid;primaryKey"`
	Version   int64     `gorm:"primaryKey"`
	Name      string
	Label     string
	Scene     json.RawMessage `gorm:"type:jsonb"`
	ActorID   *uuid.UUID      `gorm:"type:uuid"`
	CreatedAt time.Time
	Actor     string `gorm:"column:actor;->;-:migration"`
}

func (FileVersion) TableName() string { return "file_versions" }

// Mutations hold the file row lock. Existing snapshots are immutable, so avoid
// sending the entire old scene to PostgreSQL for an INSERT that would conflict.
func ensureVersion(tx *gorm.DB, file DesignFile, actor uuid.UUID) error {
	var count int64
	if err := tx.Model(&FileVersion{}).Where("file_id = ? AND version = ?", file.ID, file.CurrentVersion).Count(&count).Error; err != nil {
		return err
	}
	if count != 0 {
		return nil
	}
	return recordVersion(tx, file, actor)
}

func recordVersion(tx *gorm.DB, file DesignFile, actor uuid.UUID) error {
	if err := syncDevelopment(tx, file, actor); err != nil {
		return err
	}
	// The caller holds the file row lock and has persisted this exact version.
	// Copy JSONB inside PostgreSQL instead of transferring/decoding the full scene
	// again. This is still a durable snapshot in the same transaction, not a job
	// that can be lost after acknowledging a save.
	insert := tx.Exec(`INSERT INTO file_versions (file_id, version, name, scene, actor_id, created_at)
		SELECT id, current_version, name, scene, ?, ? FROM design_files
		WHERE id = ? AND current_version = ? ON CONFLICT (file_id, version) DO NOTHING`, actor, time.Now().UTC(), file.ID, file.CurrentVersion)
	if insert.Error != nil {
		return insert.Error
	}
	if insert.RowsAffected == 0 {
		var count int64
		if err := tx.Model(&FileVersion{}).Where("file_id = ? AND version = ?", file.ID, file.CurrentVersion).Count(&count).Error; err != nil {
			return err
		}
		if count == 0 {
			return errors.New("snapshot version does not match the locked file")
		}
	}
	return tx.Exec("DELETE FROM file_versions WHERE file_id = ? AND label = '' AND version NOT IN (SELECT version FROM file_versions WHERE file_id = ? AND label = '' ORDER BY version DESC LIMIT 50)", file.ID, file.ID).Error
}
func (r *Workbench) Versions(ctx context.Context, user, file uuid.UUID) ([]FileVersion, error) {
	db := r.DB.WithContext(ctx)
	f, err := accessibleFile(db, user, file, false, false)
	if err != nil {
		return nil, err
	}
	items := []FileVersion{}
	err = db.Table("file_versions v").Select("v.file_id,v.version,v.name,v.label,v.created_at,COALESCE(u.display_name,'原作者') AS actor").Joins("LEFT JOIN app_users u ON u.id=v.actor_id").Where("v.file_id = ?", file).Order("v.version DESC").Limit(71).Scan(&items).Error
	if err != nil {
		return nil, err
	}
	if len(items) == 0 || items[0].Version != f.CurrentVersion {
		items = append([]FileVersion{{FileID: file, Version: f.CurrentVersion, Name: f.Name, CreatedAt: f.UpdatedAt, Actor: "当前版本"}}, items...)
	}
	return items, nil
}
func (r *Workbench) Version(ctx context.Context, user, file uuid.UUID, version int64) (DesignFile, error) {
	db := r.DB.WithContext(ctx)
	f, err := accessibleFile(db, user, file, false, false)
	if err != nil {
		return f, err
	}
	if f.CurrentVersion == version {
		return f, nil
	}
	var v FileVersion
	err = db.Where("file_id = ? AND version = ?", file, version).First(&v).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return f, domain.NotFound()
	}
	if err != nil {
		return f, err
	}
	f.Scene = v.Scene
	f.Name = v.Name
	f.CurrentVersion = v.Version
	f.UpdatedAt = v.CreatedAt
	return f, nil
}
func (r *Workbench) NameVersion(ctx context.Context, user, file uuid.UUID, version int64, label string) error {
	return r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		f, err := accessibleFile(tx, user, file, true, true)
		if err != nil {
			return err
		}
		if err = ensureVersion(tx, f, user); err != nil {
			return err
		}
		var v FileVersion
		if err = tx.Where("file_id = ? AND version = ?", file, version).First(&v).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return domain.NotFound()
			}
			return err
		}
		if label != "" {
			var count int64
			if err = tx.Model(&FileVersion{}).Where("file_id = ? AND label <> '' AND version <> ?", file, version).Count(&count).Error; err != nil {
				return err
			}
			if count >= 20 {
				return domain.Invalid("每个文件最多保留 20 个命名版本")
			}
		}
		if err = tx.Model(&v).Update("label", label).Error; err != nil {
			return err
		}
		return recordVersion(tx, f, user)
	})
}
func (r *Workbench) RestoreVersion(ctx context.Context, user, file uuid.UUID, version, base int64, mutation uuid.UUID, validator *domain.SceneValidator) (DesignFile, error) {
	var result DesignFile
	encoded, _ := json.Marshal([]any{"restore", version, base})
	hash := sha256.Sum256(encoded)
	err := r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		f, err := accessibleFile(tx, user, file, true, true)
		if err != nil {
			return err
		}
		result = f
		var receipt FileOperation
		err = tx.Where("file_id = ? AND actor_id = ? AND mutation_id = ?", file, user, mutation).First(&receipt).Error
		if err == nil {
			if !bytes.Equal(receipt.RequestHash, hash[:]) {
				return domain.ReusedKey()
			}
			return nil
		}
		if !errors.Is(err, gorm.ErrRecordNotFound) {
			return err
		}
		if f.CurrentVersion != base {
			return domain.Conflict(f.CurrentVersion)
		}
		if base >= 9007199254740991 {
			return domain.Invalid("文件版本达到上限")
		}
		var v FileVersion
		if version == f.CurrentVersion {
			v = FileVersion{Scene: f.Scene}
		} else if err = tx.Where("file_id = ? AND version = ?", file, version).First(&v).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return domain.NotFound()
			}
			return err
		}
		if err = validator.ValidateStructure(v.Scene); err != nil {
			return err
		}
		if err = checkSceneAssets(tx, file, v.Scene); err != nil {
			return err
		}
		if err = ensureVersion(tx, f, user); err != nil {
			return err
		}
		result.Scene = v.Scene
		result.CurrentVersion++
		result.UpdatedAt = time.Now().UTC()
		result.Thumbnail = ""
		result.ThumbnailVersion = 0
		if err = tx.Model(&f).Updates(map[string]any{"scene": result.Scene, "current_version": result.CurrentVersion, "updated_at": result.UpdatedAt, "thumbnail": "", "thumbnail_version": 0}).Error; err != nil {
			return err
		}
		if err = recordVersion(tx, result, user); err != nil {
			return err
		}
		if err = tx.Create(&FileOperation{FileID: file, ActorID: user, MutationID: mutation, RequestHash: hash[:], ResultVersion: result.CurrentVersion, CreatedAt: result.UpdatedAt}).Error; err != nil {
			return err
		}
		return audit(tx, user, file, "version.restored")
	})
	return result, err
}
func checkSceneAssets(tx *gorm.DB, file uuid.UUID, scene json.RawMessage) error {
	var graph struct {
		Nodes map[string]struct {
			AssetID string `json:"assetId"`
		} `json:"nodes"`
	}
	if err := json.Unmarshal(scene, &graph); err != nil {
		return err
	}
	set := map[string]bool{}
	for _, n := range graph.Nodes {
		if n.AssetID != "" {
			set[n.AssetID] = true
		}
	}
	ids := []string{}
	for id := range set {
		ids = append(ids, id)
	}
	if len(ids) == 0 {
		return nil
	}
	var count int64
	if err := tx.Model(&FileAsset{}).Where("file_id = ? AND id IN ? AND state = 'ready'", file, ids).Count(&count).Error; err != nil {
		return err
	}
	if int(count) != len(ids) {
		return &domain.Error{Status: 409, Code: "ASSET_NOT_READY", Message: "版本引用的图片资源尚未就绪"}
	}
	return nil
}

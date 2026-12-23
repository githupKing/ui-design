package model

import (
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"example.com/design-workbench/server/internal/domain"
	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"strings"
	"time"
	"unicode/utf8"
)

func (r *Workbench) CreateShare(ctx context.Context, owner, fileID uuid.UUID, hash []byte, expires time.Time) (FileShare, error) {
	return r.CreateDesignLink(ctx, owner, fileID, hash, expires, ReleaseSpec{})
}

type ReleaseSpec struct {
	DisableCopy, DisableDownload bool
	Version                      int64
	RootID, Note                 string
	Validator                    *domain.SceneValidator
}

// A fixed link must fail closed if its release record is missing, even on an older server.
func permissionHash(hash []byte, noCopy, noDownload bool) []byte {
	if !noCopy && !noDownload {
		return hash
	}
	// Bind restricted tokens to their permissions. Old readers must fail closed.
	h := sha256.New()
	h.Write([]byte("design-share/permissions-v1:"))
	if noCopy {
		h.Write([]byte("C"))
	}
	if noDownload {
		h.Write([]byte("D"))
	}
	h.Write(hash)
	return h.Sum(nil)
}

func releaseHash(hash []byte) []byte {
	digest := sha256.Sum256(append([]byte("design-release/v1:"), hash...))
	return digest[:]
}

func (r *Workbench) CreateDesignLink(ctx context.Context, owner, fileID uuid.UUID, hash []byte, expires time.Time, spec ReleaseSpec) (FileShare, error) {
	spec.Note = strings.TrimSpace(spec.Note)
	if len(hash) != 32 || spec.Version < 0 || len(spec.RootID) > 256 || strings.ContainsRune(spec.Note, 0) || strings.ContainsRune(spec.RootID, 0) || utf8.RuneCountInString(spec.Note) > 120 || (spec.Version == 0 && (spec.RootID != "" || spec.Note != "")) {
		return FileShare{}, domain.Invalid("请检查交付版本、范围和说明")
	}
	if spec.Version > 0 {
		hash = releaseHash(hash)
	}
	share := FileShare{ID: uuid.New(), FileID: fileID, CreatedBy: owner, DisableCopy: spec.DisableCopy, DisableDownload: spec.DisableDownload, TokenHash: permissionHash(hash, spec.DisableCopy, spec.DisableDownload), CreatedAt: time.Now().UTC(), ExpiresAt: expires}
	err := r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		file, err := ownedFile(tx, owner, fileID, true)
		if err != nil {
			return err
		}
		var active int64
		if err := tx.Model(&FileShare{}).Where("file_id = ? AND revoked_at IS NULL AND expires_at > ?", fileID, time.Now().UTC()).Count(&active).Error; err != nil {
			return err
		}
		if active >= 50 {
			return domain.Invalid("有效分享链接已达 50 个，请先撤销旧链接")
		}
		if err := tx.Create(&share).Error; err != nil {
			return err
		}
		if spec.Version > 0 {
			if spec.Version != file.CurrentVersion {
				var v FileVersion
				err = tx.Where("file_id=? AND version=?", fileID, spec.Version).First(&v).Error
				if errors.Is(err, gorm.ErrRecordNotFound) {
					return domain.Invalid("交付版本不可用，请重新选择")
				}
				if err != nil {
					return err
				}
				file.Name, file.Scene, file.UpdatedAt = v.Name, v.Scene, v.CreatedAt
			}
			if spec.RootID != "" {
				if spec.Validator == nil {
					return domain.Invalid("无法校验区域")
				}
				file.Scene, share.RootName, err = spec.Validator.ReleaseArea(file.Scene, spec.RootID)
				if err != nil {
					return err
				}
			}
			if err = checkSceneAssets(tx, fileID, file.Scene); err != nil {
				return err
			}
			share.ReleaseVersion, share.RootID, share.Note = spec.Version, spec.RootID, spec.Note
			if err = tx.Exec(`INSERT INTO file_share_releases (share_id,file_id,version,name,root_id,root_name,note,saved_at,scene)
				VALUES (?,?,?,?,?,?,?,?,?::jsonb)`, share.ID, fileID, spec.Version, file.Name, spec.RootID, share.RootName, spec.Note, file.UpdatedAt, string(file.Scene)).Error; err != nil {
				return err
			}
			return audit(tx, owner, fileID, "share.published")
		}
		return audit(tx, owner, fileID, "share.created")
	})
	return share, err
}
func (r *Workbench) Shares(ctx context.Context, owner, fileID uuid.UUID) ([]FileShare, error) {
	db := r.DB.WithContext(ctx)
	if _, err := ownedFile(db, owner, fileID, false); err != nil {
		return nil, err
	}
	items := []FileShare{}
	err := db.Table("file_shares s").Select("s.id,s.file_id,s.disable_copy,s.disable_download,s.created_at,s.expires_at,s.revoked_at,r.version AS release_version,r.root_id,r.root_name,r.note").Joins("LEFT JOIN file_share_releases r ON r.share_id=s.id").Where("s.file_id = ?", fileID).Order("(revoked_at IS NULL AND expires_at > now()) DESC, created_at DESC, id").Limit(100).Find(&items).Error
	return items, err
}
func (r *Workbench) RevokeShare(ctx context.Context, owner, fileID, shareID uuid.UUID) error {
	return r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if _, err := ownedFile(tx, owner, fileID, true); err != nil {
			return err
		}
		var share FileShare
		err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("id = ? AND file_id = ?", shareID, fileID).First(&share).Error
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return domain.NotFound()
		}
		if err != nil {
			return err
		}
		if share.RevokedAt != nil {
			return nil
		}
		if err = tx.Model(&share).Update("revoked_at", time.Now().UTC()).Error; err != nil {
			return err
		}
		if err = tx.Exec("UPDATE file_share_releases SET scene=NULL WHERE share_id=?", share.ID).Error; err != nil {
			return err
		}
		return audit(tx, owner, fileID, "share.revoked")
	})
}
func (r *Workbench) ShareDocument(ctx context.Context, shareID uuid.UUID, hash []byte) (DesignFile, ShareInfo, error) {
	return r.readShare(ctx, shareID, hash, true)
}
func (r *Workbench) SharedFile(ctx context.Context, shareID uuid.UUID, hash []byte) (DesignFile, error) {
	file, _, err := r.readShare(ctx, shareID, hash, true)
	return file, err
}

type ShareInfo struct {
	DisableCopy, DisableDownload bool
	Fixed                        bool
	RootName                     string
	Note                         string
	ExpiresAt                    time.Time
}

func (r *Workbench) ShareManifest(ctx context.Context, shareID uuid.UUID, hash []byte) (DesignFile, ShareInfo, error) {
	return r.readShare(ctx, shareID, hash, false)
}
func (r *Workbench) readShare(ctx context.Context, shareID uuid.UUID, hash []byte, scene bool) (DesignFile, ShareInfo, error) {
	var record struct {
		DesignFile `gorm:"embedded"`
		TokenHash  []byte
		ShareInfo  `gorm:"embedded"`
	}
	if len(hash) != 32 {
		return DesignFile{}, ShareInfo{}, domain.ShareUnavailable()
	}
	// Polls need only metadata. Never transfer the full scene on a manifest request.
	fields := `f.id,f.team_id,f.owner_id,s.token_hash,s.disable_copy,s.disable_download,r.share_id IS NOT NULL AS fixed,
		coalesce(r.version,f.current_version) AS current_version,
		coalesce(r.name,f.name) AS name,coalesce(r.saved_at,f.updated_at) AS updated_at`
	if scene {
		fields += ", CASE WHEN r.share_id IS NULL THEN f.scene ELSE r.scene END AS scene"
	} else {
		fields += ", r.note, r.root_name, s.expires_at"
	}
	err := r.DB.WithContext(ctx).Table("file_shares AS s").Select(fields).
		Joins("JOIN design_files AS f ON f.id=s.file_id").
		Joins("JOIN app_users AS u ON u.id=f.owner_id").
		Joins("LEFT JOIN file_share_releases AS r ON r.share_id=s.id AND r.file_id=f.id").
		Where("s.id=? AND s.revoked_at IS NULL AND s.expires_at>CURRENT_TIMESTAMP AND f.deleted_at IS NULL AND u.disabled_at IS NULL AND (r.share_id IS NULL OR r.scene IS NOT NULL)", shareID).Take(&record).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return DesignFile{}, ShareInfo{}, domain.ShareUnavailable()
	}
	if err != nil {
		return DesignFile{}, ShareInfo{}, err
	}
	if record.Fixed {
		hash = releaseHash(hash)
	}
	hash = permissionHash(hash, record.DisableCopy, record.DisableDownload)
	if subtle.ConstantTimeCompare(record.TokenHash, hash) != 1 {
		return DesignFile{}, ShareInfo{}, domain.ShareUnavailable()
	}
	return record.DesignFile, record.ShareInfo, nil
}
func (r *Workbench) SharedAsset(ctx context.Context, shareID, fileID, assetID uuid.UUID, hash []byte) (FileAsset, error) {
	var asset FileAsset
	file, err := r.SharedFile(ctx, shareID, hash)
	if err != nil {
		return asset, err
	}
	if file.ID != fileID {
		return asset, domain.ShareUnavailable()
	}
	var scene struct {
		Nodes map[string]struct {
			AssetID string `json:"assetId"`
		}
	}
	if err = json.Unmarshal(file.Scene, &scene); err != nil {
		return asset, err
	}
	referenced := false
	for _, n := range scene.Nodes {
		if n.AssetID == assetID.String() {
			referenced = true
			break
		}
	}
	if !referenced {
		return asset, domain.ShareUnavailable()
	}
	err = r.DB.WithContext(ctx).Where("id = ? AND file_id = ? AND state = 'ready'", assetID, fileID).First(&asset).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return asset, domain.ShareUnavailable()
	}
	return asset, err
}

package model

import (
	"context"
	"crypto/sha256"
	"errors"
	"example.com/design-workbench/server/internal/domain"
	"github.com/google/uuid"
	"gorm.io/gorm"
	"time"
)

type TeamFont struct {
	ID, TeamID, CreatedBy     uuid.UUID
	Family, Style, SourceName string
	Weight                    int
	SHA256                    []byte `gorm:"column:sha256"`
	Data                      []byte
	CreatedAt                 time.Time
	ArchivedAt                *time.Time
	Size                      int64 `gorm:"->;-:migration"`
}

func fontAdmin(db *gorm.DB, user, id uuid.UUID) error {
	team, e := teamAccess(db, user, id, false, true)
	if e != nil {
		return e
	}
	if team.Role != "owner" {
		return &domain.Error{Status: 403, Code: "FONT_ADMIN_REQUIRED", Message: "仅团队所有者可管理字体"}
	}
	return nil
}
func (r *Workbench) TeamFonts(ctx context.Context, user, teamID uuid.UUID) ([]TeamFont, error) {
	db := r.DB.WithContext(ctx)
	if _, e := teamAccess(db, user, teamID, false, false); e != nil {
		return nil, e
	}
	return fontCatalog(db, teamID)
}
func fontCatalog(db *gorm.DB, teamID uuid.UUID) ([]TeamFont, error) {
	items := []TeamFont{}
	e := db.Model(&TeamFont{}).Select("id,team_id,family,style,weight,source_name,sha256,created_by,created_at,archived_at,octet_length(data) AS size").Where("team_id = ?", teamID).Order("created_at DESC,id").Find(&items).Error
	return items, e
}
func (r *Workbench) FontAdmin(ctx context.Context, user, teamID uuid.UUID) error {
	return fontAdmin(r.DB.WithContext(ctx), user, teamID)
}
func (r *Workbench) SaveTeamFonts(ctx context.Context, user, teamID uuid.UUID, name string, faces []domain.FontFace) ([]TeamFont, error) {
	result := []TeamFont{}
	e := r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if e := fontAdmin(tx, user, teamID); e != nil {
			return e
		}
		var quota struct {
			Bytes int64
			Count int64
		}
		if e := tx.Model(&TeamFont{}).Select("COALESCE(sum(octet_length(data)),0) AS bytes,count(*) AS count").Where("team_id = ?", teamID).Scan(&quota).Error; e != nil {
			return e
		}
		for _, f := range faces {
			hash := sha256.Sum256(f.Data)
			var item TeamFont
			e := tx.Where("team_id = ? AND sha256 = ?", teamID, hash[:]).First(&item).Error
			if e == nil {
				if e = tx.Model(&item).Update("archived_at", nil).Error; e != nil {
					return e
				}
				item.ArchivedAt = nil
				item.Data = nil
				item.Size = int64(len(f.Data))
				result = append(result, item)
				continue
			}
			if !errors.Is(e, gorm.ErrRecordNotFound) {
				return e
			}
			quota.Bytes += int64(len(f.Data))
			quota.Count++
			if quota.Bytes > 200<<20 || quota.Count > 100 {
				return domain.Invalid("团队字体上限为 100 款、合计 200 MiB")
			}
			item = TeamFont{ID: uuid.New(), TeamID: teamID, CreatedBy: user, Family: f.Family, Style: f.Style, Weight: f.Weight, SourceName: name, SHA256: hash[:], Data: f.Data, CreatedAt: time.Now().UTC()}
			if e = tx.Create(&item).Error; e != nil {
				return e
			}
			item.Size = int64(len(f.Data))
			item.Data = nil
			result = append(result, item)
		}
		return nil
	})
	return result, e
}
func (r *Workbench) ArchiveTeamFont(ctx context.Context, user, teamID, fontID uuid.UUID, archive bool) error {
	return r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if e := fontAdmin(tx, user, teamID); e != nil {
			return e
		}
		var value any
		if archive {
			value = time.Now().UTC()
		}
		q := tx.Model(&TeamFont{}).Where("team_id = ? AND id = ?", teamID, fontID).Update("archived_at", value)
		if q.Error != nil {
			return q.Error
		}
		if q.RowsAffected == 0 {
			return domain.NotFound()
		}
		return nil
	})
}

// File access, including explicitly shared view access, controls font delivery. Team membership
// is not required a second time for a collaborator already authorized to read this design file.
func (r *Workbench) FontFile(ctx context.Context, user, fileID, shareID uuid.UUID, hash []byte) (DesignFile, error) {
	if len(hash) > 0 {
		f, e := r.SharedFile(ctx, shareID, hash)
		if e != nil {
			return f, e
		}
		if f.ID != fileID {
			return DesignFile{}, domain.NotFound()
		}
		return f, nil
	}
	return accessibleFile(r.DB.WithContext(ctx), user, fileID, false, false)
}
func (r *Workbench) FileFonts(ctx context.Context, user, fileID, shareID uuid.UUID, hash []byte) ([]TeamFont, error) {
	f, e := r.FontFile(ctx, user, fileID, shareID, hash)
	if e != nil {
		return nil, e
	}
	if f.TeamID == nil {
		return []TeamFont{}, nil
	}
	return fontCatalog(r.DB.WithContext(ctx), *f.TeamID)
}
func (r *Workbench) ReadFileFont(ctx context.Context, user, fileID, fontID, shareID uuid.UUID, hash []byte) (TeamFont, error) {
	f, e := r.FontFile(ctx, user, fileID, shareID, hash)
	if e != nil {
		return TeamFont{}, e
	}
	if f.TeamID == nil {
		return TeamFont{}, domain.NotFound()
	}
	var font TeamFont
	e = r.DB.WithContext(ctx).Where("team_id = ? AND id = ?", *f.TeamID, fontID).First(&font).Error
	if errors.Is(e, gorm.ErrRecordNotFound) {
		e = domain.NotFound()
	}
	return font, e
}

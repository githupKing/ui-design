package model

import (
	"context"
	"encoding/json"
	"errors"
	"example.com/design-workbench/server/internal/domain"
	"github.com/google/uuid"
	"gorm.io/gorm"
	"strings"
	"time"
	"unicode/utf8"
)

type LibraryRelease struct {
	FileID                                               uuid.UUID `gorm:"primaryKey"`
	Version                                              int64     `gorm:"primaryKey"`
	Name, Notes                                          string
	Scene                                                json.RawMessage `gorm:"type:jsonb"`
	ComponentCount, GridCount, StyleCount, VariableCount int
	PublishedBy                                          *uuid.UUID
	PublishedAt                                          time.Time
}

func (r *Workbench) PublishLibrary(ctx context.Context, user, fileID uuid.UUID, base int64, notes string) (LibraryRelease, error) {
	var result LibraryRelease
	notes = strings.TrimSpace(notes)
	if base < 1 || !utf8.ValidString(notes) || utf8.RuneCountInString(notes) > 2000 {
		return result, domain.Invalid("发布说明最多 2000 字，请先保存文件")
	}
	err := r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		f, err := accessibleFile(tx, user, fileID, true, true)
		if err != nil {
			return err
		}
		if f.CurrentVersion != base {
			return domain.Conflict(f.CurrentVersion)
		}
		err = tx.Where("file_id=? AND version=?", fileID, base).First(&result).Error
		if err == nil {
			if result.Notes != notes {
				return domain.Invalid("此版本已发布；请修改文件后再发布新版本")
			}
			return nil
		}
		if !errors.Is(err, gorm.ErrRecordNotFound) {
			return err
		}
		var scene struct {
			Nodes map[string]struct {
				Component bool `json:"component"`
			}
			Variables struct {
				Items map[string]struct {
					Published bool `json:"published"`
					Library   any  `json:"library"`
				} `json:"items"`
			} `json:"variables"`
			Styles map[string]struct {
				Kind      string `json:"kind"`
				Published bool   `json:"published"`
				Library   any    `json:"library"`
			}
		}
		if err = json.Unmarshal(f.Scene, &scene); err != nil {
			return err
		}
		components, grids, styles, variables := 0, 0, 0, 0
		for _, n := range scene.Nodes {
			if n.Component {
				components++
			}
		}
		for _, s := range scene.Styles {
			if s.Kind == "grid" && s.Published && s.Library == nil {
				grids++
			}
		}
		for _, s := range scene.Styles {
			if s.Kind != "grid" && s.Published && s.Library == nil {
				styles++
			}
		}
		for _, v := range scene.Variables.Items {
			if v.Published && v.Library == nil {
				variables++
			}
		}
		result = LibraryRelease{FileID: fileID, Version: base, Name: f.Name, Notes: notes, Scene: f.Scene, ComponentCount: components, GridCount: grids, StyleCount: styles, VariableCount: variables, PublishedBy: &user, PublishedAt: time.Now().UTC().Truncate(time.Microsecond)}
		if err = tx.Create(&result).Error; err != nil {
			return err
		}
		if f.TeamID != nil {
			var team Team
			if e := tx.First(&team, "id=?", *f.TeamID).Error; e != nil {
				return e
			}
			if team.OrganizationID != nil {
				if e := orgAudit(tx, *team.OrganizationID, user, "library.published", fileID.String()); e != nil {
					return e
				}
			}
		}
		return tx.Exec("DELETE FROM library_releases WHERE file_id=? AND version NOT IN (SELECT version FROM library_releases WHERE file_id=? ORDER BY version DESC LIMIT 20)", fileID, fileID).Error
	})
	return result, err
}
func (r *Workbench) ReadLibrary(ctx context.Context, user, fileID uuid.UUID, version int64) (LibraryRelease, error) {
	db := r.DB.WithContext(ctx)
	var result LibraryRelease
	restricted, accessErr := libraryReadAccess(db, user, fileID)
	if accessErr != nil {
		return result, accessErr
	}
	q := db.Where("file_id=?", fileID)
	if version > 0 {
		q = q.Where("version=?", version)
	}
	err := q.Order("version DESC").First(&result).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		err = &domain.Error{Status: 404, Code: "LIBRARY_NOT_PUBLISHED", Message: "源文件尚未发布此共享库版本"}
	}
	if err == nil && restricted {
		result.Scene, _, err = domain.PublishedLibrary(result.Scene)
	}
	return result, err
}
func (r *Workbench) CheckLibraries(ctx context.Context, user uuid.UUID, files []uuid.UUID) ([]LibraryRelease, error) {
	result := []LibraryRelease{}
	if len(files) > 100 {
		return nil, domain.Invalid("一次最多检查 100 个共享库")
	}
	db := r.DB.WithContext(ctx)
	seen := map[uuid.UUID]bool{}
	for _, id := range files {
		if seen[id] {
			continue
		}
		seen[id] = true
		_, err := libraryReadAccess(db, user, id)
		if err != nil {
			var d *domain.Error
			if errors.As(err, &d) && (d.Status == 403 || d.Status == 404) {
				continue
			}
			return nil, err
		}
		var release LibraryRelease
		err = db.Omit("scene").Where("file_id=?", id).Order("version DESC").First(&release).Error
		if errors.Is(err, gorm.ErrRecordNotFound) {
			release = LibraryRelease{FileID: id}
			err = nil
		}
		if err != nil {
			return nil, err
		}
		result = append(result, release)
	}
	return result, nil
}

func (r *Workbench) LibraryHistory(ctx context.Context, user, fileID uuid.UUID) ([]LibraryRelease, error) {
	db := r.DB.WithContext(ctx)
	if _, err := libraryReadAccess(db, user, fileID); err != nil {
		return nil, err
	}
	result := []LibraryRelease{}
	err := db.Omit("scene").Where("file_id=?", fileID).Order("version DESC").Limit(20).Find(&result).Error
	return result, err
}

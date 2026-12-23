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

type LibraryAudience struct {
	FileID         uuid.UUID `gorm:"primaryKey"`
	OrganizationID uuid.UUID
	Enabled        bool
	UpdatedAt      time.Time
}

func libraryOrgAccess(db *gorm.DB, user, fileID uuid.UUID) error {
	if _, e := activeUser(db, user); e != nil {
		return e
	}
	var a LibraryAudience
	if e := db.First(&a, "file_id=? AND enabled=true", fileID).Error; e != nil {
		return domain.NotFound()
	}
	if _, e := orgAccess(db, user, a.OrganizationID, false, false); e != nil {
		return e
	}
	var count int64
	if e := db.Model(&DesignFile{}).Where("id=? AND deleted_at IS NULL AND team_id IN (SELECT id FROM teams WHERE organization_id=?) AND EXISTS(SELECT 1 FROM app_users u WHERE u.id=design_files.owner_id AND u.disabled_at IS NULL)", fileID, a.OrganizationID).Count(&count).Error; e != nil {
		return e
	}
	if count != 1 {
		return domain.NotFound()
	}
	return nil
}
func libraryReadAccess(db *gorm.DB, user, fileID uuid.UUID) (bool, error) {
	if _, e := accessibleFileMetadata(db, user, fileID, false, false); e == nil {
		return false, nil
	} else {
		var d *domain.Error
		if !errors.As(e, &d) || (d.Status != 403 && d.Status != 404) {
			return false, e
		}
	}
	e := libraryOrgAccess(db, user, fileID)
	return e == nil, e
}
func (r *Workbench) SetLibraryAudience(ctx context.Context, user, fileID uuid.UUID, enabled bool) error {
	return r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		f, e := accessibleFileMetadata(tx, user, fileID, false, false)
		if e != nil {
			return e
		}
		if f.TeamID == nil {
			return domain.Invalid("组织共享库需要位于组织团队中")
		}
		var team Team
		if e = tx.First(&team, "id=?", *f.TeamID).Error; e != nil {
			return e
		}
		if team.OwnerID != user || team.OrganizationID == nil {
			return domain.Invalid("仅组织团队所有者可以调整分发范围")
		}
		org, e := orgAccess(tx, user, *team.OrganizationID, true, true)
		if e != nil {
			return e
		}
		if _, e = accessibleFileMetadata(tx, user, fileID, true, true); e != nil {
			return e
		}
		var release LibraryRelease
		if enabled {
			if e = tx.First(&release, "file_id=?", fileID).Error; e != nil {
				return domain.Invalid("请先发布共享库版本")
			}
		}
		if e = tx.Clauses(clause.OnConflict{Columns: []clause.Column{{Name: "file_id"}}, DoUpdates: clause.Assignments(map[string]any{"organization_id": org.ID, "enabled": enabled, "updated_at": time.Now().UTC()})}).Create(&LibraryAudience{FileID: fileID, OrganizationID: org.ID, Enabled: enabled}).Error; e != nil {
			return e
		}
		action := "library.organization_disabled"
		if enabled {
			action = "library.organization_enabled"
		}
		return orgAudit(tx, org.ID, user, action, fileID.String())
	})
}
func (r *Workbench) LibraryCatalog(ctx context.Context, user uuid.UUID) ([]LibraryRelease, error) {
	db := r.DB.WithContext(ctx)
	if _, e := activeUser(db, user); e != nil {
		return nil, e
	}
	audiences := []LibraryAudience{}
	e := db.Where("enabled=true AND organization_id IN (SELECT id FROM organizations WHERE owner_id=? OR EXISTS(SELECT 1 FROM organization_members m WHERE m.organization_id=organizations.id AND m.user_id=? AND m.status='active'))", user, user).Limit(200).Find(&audiences).Error
	if e != nil {
		return nil, e
	}
	items := []LibraryRelease{}
	for _, a := range audiences {
		if libraryOrgAccess(db, user, a.FileID) != nil {
			continue
		}
		var release LibraryRelease
		e = db.Omit("scene").Where("file_id=?", a.FileID).Order("version DESC").First(&release).Error
		if errors.Is(e, gorm.ErrRecordNotFound) {
			continue
		}
		if e != nil {
			return nil, e
		}
		items = append(items, release)
	}
	return items, nil
}
func libraryAssetAccess(db *gorm.DB, user, fileID, assetID uuid.UUID) error {
	if e := libraryOrgAccess(db, user, fileID); e != nil {
		return e
	}
	releases := []LibraryRelease{}
	if e := db.Where("file_id=?", fileID).Limit(20).Find(&releases).Error; e != nil {
		return e
	}
	for _, release := range releases {
		_, assets, e := domain.PublishedLibrary(release.Scene)
		if e != nil {
			return e
		}
		if assets[assetID.String()] {
			return nil
		}
	}
	return domain.NotFound()
}
func (r *Workbench) LibraryAudience(ctx context.Context, user, fileID uuid.UUID) (LibraryAudience, string, bool, error) {
	db := r.DB.WithContext(ctx)
	f, e := accessibleFileMetadata(db, user, fileID, false, false)
	if e != nil {
		return LibraryAudience{}, "", false, e
	}
	if f.TeamID == nil {
		return LibraryAudience{}, "", false, nil
	}
	var team Team
	if e = db.First(&team, "id=?", *f.TeamID).Error; e != nil {
		return LibraryAudience{}, "", false, e
	}
	if team.OrganizationID == nil {
		return LibraryAudience{}, "", false, nil
	}
	var org Organization
	if e = db.First(&org, "id=?", *team.OrganizationID).Error; e != nil {
		return LibraryAudience{}, "", false, e
	}
	a := LibraryAudience{FileID: fileID, OrganizationID: org.ID}
	e = db.Where("file_id=? AND organization_id=?", fileID, org.ID).First(&a).Error
	if errors.Is(e, gorm.ErrRecordNotFound) {
		e = nil
	}
	return a, org.Name, org.OwnerID == user && team.OwnerID == user, e
}

package model

import (
	"context"
	"errors"
	"example.com/design-workbench/server/internal/domain"
	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"strings"
	"time"
)

type Folder struct {
	ID        uuid.UUID  `gorm:"type:uuid;primaryKey"`
	OwnerID   uuid.UUID  `gorm:"type:uuid"`
	ParentID  *uuid.UUID `gorm:"type:uuid"`
	Name      string
	CreatedAt time.Time
}

func (Folder) TableName() string { return "design_folders" }

type FileFilter struct {
	TeamID           string
	Search, FolderID string
	Trash            bool
}

func (r *Workbench) Folders(ctx context.Context, user uuid.UUID) ([]Folder, error) {
	db := r.DB.WithContext(ctx)
	if _, err := activeUser(db, user); err != nil {
		return nil, err
	}
	items := []Folder{}
	err := db.Where("owner_id = ?", user).Order("name,id").Find(&items).Error
	return items, err
}
func lockFolderOwner(tx *gorm.DB, user uuid.UUID) error {
	var owner User
	err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("id = ? AND disabled_at IS NULL", user).First(&owner).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return domain.AuthRequired()
	}
	return err
}
func ownedFolder(tx *gorm.DB, user, id uuid.UUID) (Folder, error) {
	var f Folder
	err := tx.Where("id = ? AND owner_id = ?", id, user).First(&f).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return f, domain.NotFound()
	}
	return f, err
}
func (r *Workbench) CreateFolder(ctx context.Context, user uuid.UUID, parent *uuid.UUID, name string) (Folder, error) {
	result := Folder{ID: uuid.New(), OwnerID: user, ParentID: parent, Name: name}
	err := r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := lockFolderOwner(tx, user); err != nil {
			return err
		}
		var count int64
		if err := tx.Model(&Folder{}).Where("owner_id = ?", user).Count(&count).Error; err != nil {
			return err
		}
		if count >= 200 {
			return domain.Invalid("最多创建 200 个文件夹")
		}
		next := parent
		for depth := 1; next != nil; depth++ {
			if depth >= 8 {
				return domain.Invalid("文件夹最多 8 层")
			}
			f, err := ownedFolder(tx, user, *next)
			if err != nil {
				return err
			}
			next = f.ParentID
		}
		return tx.Create(&result).Error
	})
	return result, err
}
func (r *Workbench) RenameFolder(ctx context.Context, user, id uuid.UUID, name string) (Folder, error) {
	var result Folder
	err := r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := lockFolderOwner(tx, user); err != nil {
			return err
		}
		var err error
		result, err = ownedFolder(tx, user, id)
		if err != nil {
			return err
		}
		result.Name = name
		return tx.Model(&result).Update("name", name).Error
	})
	return result, err
}

// Serialize every folder-tree mutation on its owner to prevent concurrent
// moves from introducing cycles or bypassing the eight-level depth limit.
func (r *Workbench) MoveFolder(ctx context.Context, user, id uuid.UUID, parent *uuid.UUID) (Folder, error) {
	var result Folder
	err := r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := lockFolderOwner(tx, user); err != nil {
			return err
		}
		var err error
		result, err = ownedFolder(tx, user, id)
		if err != nil {
			return err
		}
		var folders []Folder
		if err = tx.Where("owner_id = ?", user).Find(&folders).Error; err != nil {
			return err
		}
		byID := make(map[uuid.UUID]Folder, len(folders))
		for _, f := range folders {
			byID[f.ID] = f
		}
		if parent != nil {
			if _, ok := byID[*parent]; !ok {
				return domain.NotFound()
			}
		}
		result.ParentID = parent
		byID[id] = result
		for _, f := range byID {
			seen := map[uuid.UUID]bool{}
			for depth, next := 1, &f.ID; next != nil; depth++ {
				if seen[*next] {
					return domain.Invalid("不能移入自身或子项目")
				}
				if depth > 8 {
					return domain.Invalid("项目最多 8 层")
				}
				seen[*next] = true
				ancestor, ok := byID[*next]
				if !ok {
					return domain.NotFound()
				}
				next = ancestor.ParentID
			}
		}
		return tx.Model(&Folder{}).Where("id = ? AND owner_id = ?", id, user).Update("parent_id", parent).Error
	})
	return result, err
}
func (r *Workbench) DeleteFolder(ctx context.Context, user, id uuid.UUID) error {
	return r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := lockFolderOwner(tx, user); err != nil {
			return err
		}
		if _, err := ownedFolder(tx, user, id); err != nil {
			return err
		}
		var count int64
		if err := tx.Model(&Folder{}).Where("parent_id = ?", id).Count(&count).Error; err != nil {
			return err
		}
		if count > 0 {
			return domain.Invalid("请先移除子文件夹")
		}
		if err := tx.Model(&DesignFile{}).Where("folder_id = ? AND deleted_at IS NULL", id).Count(&count).Error; err != nil {
			return err
		}
		if count > 0 {
			return domain.Invalid("请先将文件移出文件夹")
		}
		if err := tx.Model(&DesignFile{}).Where("folder_id = ?", id).Update("folder_id", nil).Error; err != nil {
			return err
		}
		return tx.Delete(&Folder{}, "id = ?", id).Error
	})
}
func (r *Workbench) MoveFile(ctx context.Context, user, id uuid.UUID, folder *uuid.UUID) error {
	return r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := lockFolderOwner(tx, user); err != nil {
			return err
		}
		if folder != nil {
			if _, err := ownedFolder(tx, user, *folder); err != nil {
				return err
			}
		}
		file, err := ownedFile(tx, user, id, true)
		if err != nil {
			return err
		}
		if file.TeamID != nil && folder != nil {
			return domain.Invalid("团队文件不使用个人文件夹")
		}
		return tx.Model(&file).Updates(map[string]any{"folder_id": folder, "updated_at": time.Now().UTC()}).Error
	})
}
func (r *Workbench) RestoreFile(ctx context.Context, user, id uuid.UUID) error {
	return r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if _, err := activeUser(tx, user); err != nil {
			return err
		}
		var f DesignFile
		err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("id = ? AND owner_id = ?", id, user).First(&f).Error
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return domain.NotFound()
		}
		if err != nil {
			return err
		}
		if f.DeletedAt == nil {
			return nil
		}
		if err = tx.Model(&f).Updates(map[string]any{"deleted_at": nil, "updated_at": time.Now().UTC()}).Error; err != nil {
			return err
		}
		return audit(tx, user, id, "file.restored")
	})
}
func (r *Workbench) Thumbnail(ctx context.Context, user, id uuid.UUID, version int64, data string) error {
	return r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		f, err := accessibleFile(tx, user, id, true, true)
		if err != nil {
			return err
		}
		if f.CurrentVersion != version {
			return domain.Conflict(f.CurrentVersion)
		}
		return tx.Model(&f).Updates(map[string]any{"thumbnail": data, "thumbnail_version": version}).Error
	})
}
func escapeSearch(value string) string {
	return strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(value)
}

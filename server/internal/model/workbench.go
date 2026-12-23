package model

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"example.com/design-workbench/server/internal/domain"
	"github.com/google/uuid"
	"github.com/zeromicro/go-zero/core/syncx"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"sync"
	"time"
)

type Workbench struct {
	DB            *gorm.DB
	MailEnabled   bool
	BillingAdmins map[uuid.UUID]bool
	liveOnce      sync.Once
	liveCache     *liveScenes
	deltaOnce     sync.Once
	deltaFlight   syncx.SingleFlight
	deltaSlots    chan struct{}
}

func activeUser(db *gorm.DB, owner uuid.UUID) (User, error) {
	var user User
	err := db.Where("id = ? AND disabled_at IS NULL", owner).First(&user).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return user, domain.AuthRequired()
	}
	return user, err
}
func ownedFile(db *gorm.DB, owner, id uuid.UUID, lock bool) (DesignFile, error) {
	var file DesignFile
	if _, err := activeUser(db, owner); err != nil {
		return file, err
	}
	query := db.Where("id = ? AND owner_id = ? AND deleted_at IS NULL", id, owner)
	if lock {
		query = query.Clauses(clause.Locking{Strength: "UPDATE"})
	}
	err := query.First(&file).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return file, domain.NotFound()
	}
	return file, err
}
func audit(db *gorm.DB, owner, file uuid.UUID, action string) error {
	if e := db.Create(&AuditEvent{ID: uuid.New(), ActorUserID: &owner, FileID: &file, Action: action, RequestID: uuid.NewString(), Metadata: json.RawMessage(`{}`)}).Error; e != nil {
		return e
	}
	if action != "file.created" && action != "file.deleted" && action != "file.restored" {
		return nil
	}
	var row struct{ OrganizationID *uuid.UUID }
	if e := db.Table("design_files f").Select("t.organization_id").Joins("JOIN teams t ON t.id=f.team_id").Where("f.id=?", file).Scan(&row).Error; e != nil {
		return e
	}
	if row.OrganizationID != nil {
		return orgAudit(db, *row.OrganizationID, owner, action, file.String())
	}
	return nil
}
func (r *Workbench) User(ctx context.Context, id uuid.UUID) (User, error) {
	return activeUser(r.DB.WithContext(ctx), id)
}
func (r *Workbench) UserByEmail(ctx context.Context, email string) (User, error) {
	var user User
	err := r.DB.WithContext(ctx).Where("email = ?", email).First(&user).Error
	return user, err
}
func (r *Workbench) CreateUser(ctx context.Context, user *User) error {
	err := r.DB.WithContext(ctx).Create(user).Error
	if errors.Is(err, gorm.ErrDuplicatedKey) {
		return &domain.Error{Status: 409, Code: "EMAIL_IN_USE", Message: "该邮箱已注册"}
	}
	return err
}
func (r *Workbench) Files(ctx context.Context, owner uuid.UUID, page, size int, filters ...FileFilter) ([]DesignFile, int64, error) {
	db := r.DB.WithContext(ctx)
	if _, err := activeUser(db, owner); err != nil {
		return nil, 0, err
	}
	query := db.Model(&DesignFile{}).Where("deleted_at IS NULL AND (owner_id = ? OR (team_id IS NULL AND EXISTS (SELECT 1 FROM file_members m WHERE m.file_id = design_files.id AND m.user_id = ?)) OR EXISTS (SELECT 1 FROM team_members m WHERE m.team_id = design_files.team_id AND m.user_id = ?)) AND EXISTS (SELECT 1 FROM app_users u WHERE u.id = design_files.owner_id AND u.disabled_at IS NULL)", owner, owner, owner)
	filter := FileFilter{}
	if len(filters) > 0 {
		filter = filters[0]
	}
	if filter.Trash {
		query = db.Model(&DesignFile{}).Where("owner_id = ? AND deleted_at IS NOT NULL", owner)
	}
	if filter.TeamID != "" {
		query = query.Where("team_id = ?", filter.TeamID)
	}
	if filter.Search != "" {
		query = query.Where("name ILIKE ?", "%"+escapeSearch(filter.Search)+"%")
	}
	if filter.FolderID != "" {
		query = query.Where("folder_id = ? AND owner_id = ?", filter.FolderID, owner)
	}
	var count int64
	if err := query.Count(&count).Error; err != nil {
		return nil, 0, err
	}
	files := []DesignFile{}
	err := query.Select("id, owner_id, team_id, name, current_version, updated_at, folder_id, thumbnail, thumbnail_version, deleted_at, CASE WHEN owner_id = ? THEN 'owner' WHEN team_id IS NOT NULL THEN (SELECT role FROM team_members m WHERE m.team_id = design_files.team_id AND m.user_id = ?) ELSE (SELECT role FROM file_members m WHERE m.file_id = design_files.id AND m.user_id = ?) END AS role", owner, owner, owner).Order("updated_at DESC, id").Limit(size).Offset((page - 1) * size).Find(&files).Error
	return files, count, err
}
func (r *Workbench) File(ctx context.Context, owner, id uuid.UUID) (DesignFile, error) {
	return accessibleFile(r.DB.WithContext(ctx), owner, id, false, false)
}
func (r *Workbench) CreateFile(ctx context.Context, owner, request uuid.UUID, name string, teams ...uuid.UUID) (DesignFile, error) {
	var result DesignFile
	err := r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		actor := owner
		var teamID *uuid.UUID
		if len(teams) > 0 && teams[0] != uuid.Nil {
			// Owner account first, then team: same lock order as quota and team deletion.
			var team Team
			if e := tx.First(&team, "id = ?", teams[0]).Error; e != nil {
				return domain.NotFound()
			}
			owner = team.OwnerID
			if e := lockAccount(tx, owner); e != nil {
				return e
			}
			team, e := teamAccess(tx, actor, teams[0], true, true)
			if e != nil {
				return e
			}
			if team.OwnerID != owner {
				return &domain.Error{Status: 409, Code: "TEAM_CHANGED", Message: "团队所有者已变化，请重试"}
			}
			teamID = &team.ID
			result.Role = team.Role
		} else {
			if e := lockAccount(tx, owner); e != nil {
				return e
			}
			result.Role = "owner"
		}
		// Serialize per-creator request receipts even across teams owned by different accounts.
		if e := tx.Exec("SELECT pg_advisory_xact_lock(hashtextextended(?,0))", "file-create:"+actor.String()+":"+request.String()).Error; e != nil {
			return e
		}
		err := tx.Where("created_by = ? AND client_request_id = ?", actor, request).First(&result).Error
		if err == nil {
			if result.CreateRequestName != name || (result.TeamID == nil) != (teamID == nil) || (teamID != nil && *result.TeamID != *teamID) || (result.CreatedBy != nil && *result.CreatedBy != actor) {
				return domain.ReusedKey()
			}
			if result.DeletedAt != nil {
				return domain.NotFound()
			}
			accessible, e := accessibleFile(tx, actor, result.ID, true, false)
			if e != nil {
				return e
			}
			result.Role = accessible.Role
			return nil
		}
		if !errors.Is(err, gorm.ErrRecordNotFound) {
			return err
		}
		result = DesignFile{ID: uuid.New(), OwnerID: owner, TeamID: teamID, CreatedBy: &actor, Role: result.Role, ClientRequestID: request, CreateRequestName: name, Name: name, CurrentVersion: 1, Scene: json.RawMessage(`{"schemaVersion":1,"pages":[{"id":"page_main","name":"页面 1","children":[]}],"nodes":{},"styles":{}}`)}
		if err = tx.Create(&result).Error; err != nil {
			return err
		}
		if err = recordVersion(tx, result, actor); err != nil {
			return err
		}
		return audit(tx, actor, result.ID, "file.created")
	})
	return result, err
}
func (r *Workbench) Rename(ctx context.Context, owner, id uuid.UUID, name string) (DesignFile, error) {
	var file DesignFile
	err := r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var err error
		file, err = ownedFile(tx, owner, id, true)
		if err != nil {
			return err
		}
		file.Name = name
		file.UpdatedAt = time.Now().UTC()
		return tx.Model(&DesignFile{}).Where("id = ?", id).Updates(map[string]any{"name": name, "updated_at": file.UpdatedAt}).Error
	})
	return file, err
}
func (r *Workbench) Delete(ctx context.Context, owner, id uuid.UUID) error {
	return r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if _, err := activeUser(tx, owner); err != nil {
			return err
		}
		var file DesignFile
		err := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("id = ? AND owner_id = ?", id, owner).First(&file).Error
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return domain.NotFound()
		}
		if err != nil {
			return err
		}
		if file.DeletedAt != nil {
			return nil
		}
		now := time.Now().UTC()
		if err = tx.Model(&file).Updates(map[string]any{"deleted_at": now, "updated_at": now}).Error; err != nil {
			return err
		}
		if err = tx.Model(&FileShare{}).Where("file_id = ? AND revoked_at IS NULL", id).Update("revoked_at", now).Error; err != nil {
			return err
		}
		if e := tx.Model(&CommunityResource{}).Where("file_id=?", id).Update("published", false).Error; e != nil {
			return e
		}
		return audit(tx, owner, id, "file.deleted")
	})
}

type SaveInput struct {
	OwnerID, FileID, MutationID uuid.UUID
	BaseVersion                 int64
	Scene                       json.RawMessage
	Assets                      []string
}

func (r *Workbench) Save(ctx context.Context, input SaveInput) (SaveRequest, error) {
	encoded, err := json.Marshal(struct {
		BaseVersion int64           `json:"baseVersion"`
		Scene       json.RawMessage `json:"scene"`
	}{input.BaseVersion, input.Scene})
	if err != nil {
		return SaveRequest{}, err
	}
	hash := sha256.Sum256(encoded)
	var result SaveRequest
	err = r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		file, err := ownedFile(tx, input.OwnerID, input.FileID, true)
		if err != nil {
			return err
		}
		err = tx.Where("file_id = ? AND mutation_id = ?", input.FileID, input.MutationID).First(&result).Error
		if err == nil {
			if !bytes.Equal(result.RequestHash, hash[:]) {
				return domain.ReusedKey()
			}
			return nil
		}
		if !errors.Is(err, gorm.ErrRecordNotFound) {
			return err
		}
		if file.CurrentVersion != input.BaseVersion {
			return domain.Conflict(file.CurrentVersion)
		}
		if file.CurrentVersion >= 9007199254740991 {
			return domain.Invalid("文件版本已达到上限，请另存副本")
		}
		if len(input.Assets) > 0 {
			var count int64
			if err = tx.Model(&FileAsset{}).Where("file_id = ? AND id IN ? AND state = 'ready'", input.FileID, input.Assets).Count(&count).Error; err != nil {
				return err
			}
			if count != int64(len(input.Assets)) {
				return &domain.Error{Status: 409, Code: "ASSET_NOT_READY", Message: "图片尚未完成上传，设计稿已保留在本机"}
			}
		}
		now := time.Now().UTC()
		result = SaveRequest{FileID: input.FileID, MutationID: input.MutationID, RequestHash: hash[:], BaseVersion: input.BaseVersion, ResultVersion: file.CurrentVersion + 1, SavedAt: now}
		if err = ensureVersion(tx, file, input.OwnerID); err != nil {
			return err
		}
		if err = tx.Model(&file).Updates(map[string]any{"scene": input.Scene, "current_version": result.ResultVersion, "updated_at": now}).Error; err != nil {
			return err
		}
		file.Scene = input.Scene
		file.CurrentVersion = result.ResultVersion
		file.UpdatedAt = now
		if err = recordVersion(tx, file, input.OwnerID); err != nil {
			return err
		}
		return tx.Create(&result).Error
	})
	return result, err
}

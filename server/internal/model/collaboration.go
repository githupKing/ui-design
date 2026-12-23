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
	"gorm.io/gorm/clause"
	"time"
)

type FileMember struct {
	FileID    uuid.UUID `gorm:"type:uuid;primaryKey"`
	UserID    uuid.UUID `gorm:"type:uuid;primaryKey"`
	Role      string
	CreatedAt time.Time
}

func (FileMember) TableName() string { return "file_members" }

type FileOperation struct {
	FileID        uuid.UUID `gorm:"type:uuid;primaryKey"`
	ActorID       uuid.UUID `gorm:"type:uuid;primaryKey"`
	MutationID    uuid.UUID `gorm:"type:uuid;primaryKey"`
	RequestHash   []byte
	ResultVersion int64
	CreatedAt     time.Time
}

func (FileOperation) TableName() string { return "file_operations" }

type Member struct {
	UserID      uuid.UUID
	Email       string
	DisplayName string
	Role        string
}

func accessibleFile(db *gorm.DB, user, id uuid.UUID, write, lock bool) (DesignFile, error) {
	return accessibleFileAtVersion(db, user, id, write, lock, nil)
}

// A sync poll only needs the scene when its version differs. Selecting both in
// one statement keeps the returned version and scene consistent during writes.
func accessibleFileAtVersion(db *gorm.DB, user, id uuid.UUID, write, lock bool, knownVersion *int64) (DesignFile, error) {
	return accessibleFileQuery(db, user, id, write, lock, knownVersion, false)
}
func accessibleFileMetadata(db *gorm.DB, user, id uuid.UUID, write, lock bool) (DesignFile, error) {
	return accessibleFileQuery(db, user, id, write, lock, nil, true)
}
func accessibleFileQuery(db *gorm.DB, user, id uuid.UUID, write, lock bool, knownVersion *int64, metadata bool) (DesignFile, error) {
	var file DesignFile
	if _, err := activeUser(db, user); err != nil {
		return file, err
	}
	query := db.Where("id = ? AND deleted_at IS NULL AND EXISTS (SELECT 1 FROM app_users u WHERE u.id = design_files.owner_id AND u.disabled_at IS NULL)", id)
	if knownVersion != nil {
		query = query.Select("id, owner_id, team_id, name, current_version, updated_at, CASE WHEN current_version <> ? THEN scene ELSE NULL END AS scene", *knownVersion)
	}
	if metadata {
		query = query.Select("id,owner_id,team_id,name,current_version,updated_at")
	}
	if lock {
		query = query.Clauses(clause.Locking{Strength: "UPDATE"})
	}
	if err := query.First(&file).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return file, domain.NotFound()
		}
		return file, err
	}
	if file.OwnerID == user {
		file.Role = "owner"
		return file, nil
	}
	if file.TeamID != nil {
		team, e := teamAccess(db, user, *file.TeamID, write, false)
		if e != nil {
			return file, e
		}
		file.Role = team.Role
		return file, nil
	}
	var member FileMember
	if err := db.Where("file_id = ? AND user_id = ?", id, user).First(&member).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return file, domain.NotFound()
		}
		return file, err
	}
	file.Role = member.Role
	if write && member.Role != "editor" {
		return file, &domain.Error{Status: 403, Code: "READ_ONLY", Message: "当前账号只有查看权限，本地修改已保留"}
	}
	return file, nil
}
func (r *Workbench) Members(ctx context.Context, user, fileID uuid.UUID) ([]Member, error) {
	db := r.DB.WithContext(ctx)
	file, err := accessibleFile(db, user, fileID, false, false)
	if err != nil {
		return nil, err
	}
	return r.membersForFile(ctx, user, file)
}

// AccessFile checks current file permissions and returns metadata without loading the scene.
func (r *Workbench) AccessFile(ctx context.Context, user, fileID uuid.UUID) (DesignFile, error) {
	return accessibleFileMetadata(r.DB.WithContext(ctx), user, fileID, false, false)
}

// SyncFile checks current permissions on every poll, including unchanged files.
// Reuse the authorized metadata for membership instead of loading the scene twice.
func (r *Workbench) SyncFile(ctx context.Context, user, fileID uuid.UUID, knownVersion int64) (DesignFile, []Member, error) {
	file, err := accessibleFileMetadata(r.DB.WithContext(ctx), user, fileID, false, false)
	if err != nil {
		return file, nil, err
	}
	if file.CurrentVersion != knownVersion {
		file.Scene, err = r.sceneBytes(r.DB.WithContext(ctx), file)
		if err != nil {
			return file, nil, err
		}
	}
	members, err := r.membersForFile(ctx, user, file)
	return file, members, err
}

func (r *Workbench) membersForFile(ctx context.Context, user uuid.UUID, file DesignFile) ([]Member, error) {
	db := r.DB.WithContext(ctx)
	if file.TeamID != nil {
		return r.TeamMembers(ctx, user, *file.TeamID)
	}
	var owner User
	if err := db.First(&owner, "id = ?", file.OwnerID).Error; err != nil {
		return nil, err
	}
	members := []Member{}
	err := db.Table("file_members m").Select("m.user_id, u.email, u.display_name, m.role").Joins("JOIN app_users u ON u.id = m.user_id AND u.disabled_at IS NULL").Where("m.file_id = ?", file.ID).Order("m.created_at, m.user_id").Scan(&members).Error
	return append([]Member{{owner.ID, owner.Email, owner.DisplayName, "owner"}}, members...), err
}
func (r *Workbench) AddMember(ctx context.Context, owner, fileID uuid.UUID, email, role string) error {
	if role != "editor" && role != "viewer" {
		return domain.Invalid("成员角色必须为 editor 或 viewer")
	}
	return r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		file, err := ownedFile(tx, owner, fileID, true)
		if err != nil {
			return err
		}
		if file.TeamID != nil {
			return domain.Invalid("团队文件请在团队成员中管理权限")
		}
		user, err := memberAccount(tx, email)
		if err != nil {
			return err
		}
		if user.ID == owner {
			return domain.Invalid("所有者角色不能修改")
		}
		var count int64
		if err := tx.Model(&FileMember{}).Where("file_id = ? AND user_id <> ?", fileID, user.ID).Count(&count).Error; err != nil {
			return err
		}
		if count >= 50 {
			return domain.Invalid("一个文件最多邀请 50 个成员")
		}
		member := FileMember{FileID: fileID, UserID: user.ID, Role: role, CreatedAt: time.Now().UTC()}
		if err := tx.Clauses(clause.OnConflict{Columns: []clause.Column{{Name: "file_id"}, {Name: "user_id"}}, DoUpdates: clause.Assignments(map[string]any{"role": role})}).Create(&member).Error; err != nil {
			return err
		}
		return audit(tx, owner, fileID, "member.updated")
	})
}
func (r *Workbench) RemoveMember(ctx context.Context, owner, fileID, user uuid.UUID) error {
	return r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		file, err := ownedFile(tx, owner, fileID, true)
		if err != nil {
			return err
		}
		if file.TeamID != nil {
			return domain.Invalid("团队文件请在团队成员中管理权限")
		}
		if user == owner {
			return domain.Invalid("不能移除所有者")
		}
		if err := tx.Where("file_id = ? AND user_id = ?", fileID, user).Delete(&FileMember{}).Error; err != nil {
			return err
		}
		return audit(tx, owner, fileID, "member.removed")
	})
}

type OperationsInput struct {
	UserID, FileID, MutationID uuid.UUID
	BaseVersion                int64
	Changes                    []domain.SceneChange
}

func (r *Workbench) ApplyOperations(ctx context.Context, input OperationsInput, validator *domain.SceneValidator) (DesignFile, int64, error) {
	var result DesignFile
	var committed int64
	release, err := r.live().enter(ctx, input.FileID)
	if err != nil {
		return result, 0, err
	}
	defer release()
	var proof *domain.ValidatedScene
	var transition []domain.SceneChange
	var previous int64
	encoded, err := json.Marshal(struct {
		BaseVersion int64
		Changes     []domain.SceneChange
	}{input.BaseVersion, input.Changes})
	if err != nil {
		return result, 0, err
	}
	hash := sha256.Sum256(encoded)
	err = r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		file, err := accessibleFileMetadata(tx, input.UserID, input.FileID, true, true)
		if err != nil {
			return err
		}
		file.Scene, err = r.sceneBytes(tx, file)
		if err != nil {
			return err
		}
		result = file
		var receipt FileOperation
		err = tx.Where("file_id = ? AND actor_id = ? AND mutation_id = ?", input.FileID, input.UserID, input.MutationID).First(&receipt).Error
		if err == nil {
			if !bytes.Equal(receipt.RequestHash, hash[:]) {
				return domain.ReusedKey()
			}
			committed = receipt.ResultVersion
			return nil
		}
		if !errors.Is(err, gorm.ErrRecordNotFound) {
			return err
		}
		if input.BaseVersion < 1 || input.BaseVersion > file.CurrentVersion {
			return domain.Conflict(file.CurrentVersion)
		}
		if file.CurrentVersion >= 9007199254740991 {
			return domain.Invalid("文件版本已达到上限")
		}
		base := r.live().get(file.ID, file.CurrentVersion)
		if base == nil || !base.Uses(validator) {
			base, err = validator.PrepareScene(file.Scene)
			if err != nil {
				return err
			}
		}
		edit, err := base.Apply(input.Changes)
		if err != nil {
			if de, ok := err.(*domain.Error); ok && de.Code == "VERSION_CONFLICT" {
				return domain.Conflict(file.CurrentVersion)
			}
			return err
		}
		scene := edit.Scene.Bytes()
		ids := edit.Scene.Assets()
		if len(ids) > 0 {
			var count int64
			if err = tx.Model(&FileAsset{}).Where("file_id = ? AND id IN ? AND state = 'ready'", input.FileID, ids).Count(&count).Error; err != nil {
				return err
			}
			if int(count) != len(ids) {
				return &domain.Error{Status: 409, Code: "ASSET_NOT_READY", Message: "图片尚未完成上传"}
			}
		}
		if err = ensureVersion(tx, file, input.UserID); err != nil {
			return err
		}
		committed = file.CurrentVersion + 1
		now := time.Now().UTC()
		var persisted any = scene
		if edit.Replacements != nil {
			replacement, _ := json.Marshal(edit.Replacements)
			persisted = gorm.Expr("jsonb_set(scene, '{nodes}', (scene->'nodes') || ?::jsonb)", string(replacement))
		}
		if err = tx.Model(&file).Updates(map[string]any{"scene": persisted, "current_version": committed, "updated_at": now}).Error; err != nil {
			return err
		}
		receipt = FileOperation{FileID: input.FileID, ActorID: input.UserID, MutationID: input.MutationID, RequestHash: hash[:], ResultVersion: committed, CreatedAt: now}
		result.Scene = scene
		result.CurrentVersion = committed
		result.UpdatedAt = now
		if err = recordVersion(tx, result, input.UserID); err != nil {
			return err
		}
		if err = tx.Create(&receipt).Error; err != nil {
			return err
		}
		proof = edit.Scene
		transition = edit.Delta
		previous = committed - 1
		return nil
	})
	if err == nil && proof != nil {
		r.live().put(input.FileID, committed, proof, previous, transition)
	}
	return result, committed, err
}

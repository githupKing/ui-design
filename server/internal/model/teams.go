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
	"unicode/utf8"
)

type Team struct {
	OrganizationID                      *uuid.UUID
	ID                                  uuid.UUID `gorm:"type:uuid;primaryKey"`
	OwnerID, ClientRequestID, CreatedBy uuid.UUID
	Name, CreateRequestName             string
	CreatedAt, UpdatedAt                time.Time
	Role                                string `gorm:"->;-:migration"`
	MemberCount                         int64  `gorm:"->;-:migration"`
}
type TeamMember struct {
	TeamID, UserID uuid.UUID `gorm:"type:uuid;primaryKey"`
	Role           string
	CreatedAt      time.Time
}

func validTeamName(name string) bool {
	return name == strings.TrimSpace(name) && utf8.ValidString(name) && utf8.RuneCountInString(name) > 0 && utf8.RuneCountInString(name) <= 120
}
func teamAccess(db *gorm.DB, user, id uuid.UUID, write, lock bool) (Team, error) {
	var team Team
	if _, e := activeUser(db, user); e != nil {
		return team, e
	}
	q := db.Where("id = ? AND EXISTS (SELECT 1 FROM app_users u WHERE u.id = teams.owner_id AND u.disabled_at IS NULL)", id)
	if lock {
		q = q.Clauses(clause.Locking{Strength: "UPDATE"})
	}
	e := q.First(&team).Error
	if errors.Is(e, gorm.ErrRecordNotFound) {
		return team, domain.NotFound()
	}
	if e != nil {
		return team, e
	}
	if team.OwnerID == user {
		team.Role = "owner"
		return team, nil
	}
	var m TeamMember
	e = db.Where("team_id = ? AND user_id = ?", id, user).First(&m).Error
	if errors.Is(e, gorm.ErrRecordNotFound) {
		return team, domain.NotFound()
	}
	if e != nil {
		return team, e
	}
	team.Role = m.Role
	if write && m.Role != "editor" {
		return team, &domain.Error{Status: 403, Code: "READ_ONLY", Message: "当前团队权限为只读"}
	}
	return team, nil
}
func (r *Workbench) Teams(ctx context.Context, user uuid.UUID) ([]Team, error) {
	db := r.DB.WithContext(ctx)
	if _, e := activeUser(db, user); e != nil {
		return nil, e
	}
	items := []Team{}
	e := db.Model(&Team{}).Select("teams.*, CASE WHEN owner_id = ? THEN 'owner' ELSE (SELECT role FROM team_members m WHERE m.team_id = teams.id AND m.user_id = ?) END AS role, 1+(SELECT count(*) FROM team_members m JOIN app_users u ON u.id=m.user_id AND u.disabled_at IS NULL WHERE m.team_id = teams.id) AS member_count", user, user).Where("(owner_id = ? OR EXISTS (SELECT 1 FROM team_members m WHERE m.team_id=teams.id AND m.user_id=?)) AND EXISTS (SELECT 1 FROM app_users u WHERE u.id=teams.owner_id AND u.disabled_at IS NULL)", user, user).Order("created_at, id").Find(&items).Error
	return items, e
}
func (r *Workbench) CreateTeam(ctx context.Context, user, request uuid.UUID, name string) (Team, error) {
	var team Team
	if !validTeamName(name) {
		return team, domain.Invalid("团队名称长度需为 1–120 个字符")
	}
	e := r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if e := lockAccount(tx, user); e != nil {
			return e
		}
		e := tx.Where("created_by = ? AND client_request_id = ?", user, request).First(&team).Error
		if e == nil {
			if team.CreateRequestName != name {
				return domain.ReusedKey()
			}
			team, e = teamAccess(tx, user, team.ID, false, false)
			return e
		}
		if !errors.Is(e, gorm.ErrRecordNotFound) {
			return e
		}
		var sub AccountSubscription
		e = tx.Where("user_id = ?", user).First(&sub).Error
		if e != nil && !errors.Is(e, gorm.ErrRecordNotFound) {
			return e
		}
		p, ok := FindPlan(sub.Plan)
		if !ok || !sub.ExpiresAt.After(time.Now()) {
			return &domain.Error{Status: 403, Code: "SUBSCRIPTION_REQUIRED", Message: "请先开通或续费套餐；现有团队协作不受影响"}
		}
		var count int64
		if e = tx.Model(&Team{}).Where("owner_id = ?", user).Count(&count).Error; e != nil {
			return e
		}
		if count >= p.TeamLimit {
			return &domain.Error{Status: 409, Code: "TEAM_LIMIT", Message: "已达到套餐可创建的团队数量"}
		}
		team = Team{ID: uuid.New(), OwnerID: user, CreatedBy: user, ClientRequestID: request, Name: name, CreateRequestName: name, Role: "owner", MemberCount: 1}
		return tx.Create(&team).Error
	})
	return team, e
}
func (r *Workbench) RenameTeam(ctx context.Context, user, id uuid.UUID, name string) (Team, error) {
	var team Team
	if !validTeamName(name) {
		return team, domain.Invalid("团队名称无效")
	}
	e := r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var e error
		team, e = teamAccess(tx, user, id, false, true)
		if e != nil {
			return e
		}
		if team.OwnerID != user {
			return domain.NotFound()
		}
		team.Name = name
		return tx.Model(&team).Updates(map[string]any{"name": name, "updated_at": time.Now().UTC()}).Error
	})
	return team, e
}
func (r *Workbench) DeleteTeam(ctx context.Context, user, id uuid.UUID) error {
	return r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if e := lockAccount(tx, user); e != nil {
			return e
		}
		team, e := teamAccess(tx, user, id, false, true)
		if e != nil {
			return e
		}
		if team.OwnerID != user {
			return domain.NotFound()
		}
		var count int64
		if e = tx.Model(&DesignFile{}).Where("team_id = ?", id).Count(&count).Error; e != nil {
			return e
		}
		if count > 0 {
			return domain.Invalid("请先将团队文件移回个人空间，含回收站文件；非空团队不能删除")
		}
		return tx.Delete(&Team{}, "id = ?", id).Error
	})
}
func (r *Workbench) TeamMembers(ctx context.Context, user, id uuid.UUID) ([]Member, error) {
	db := r.DB.WithContext(ctx)
	team, e := teamAccess(db, user, id, false, false)
	if e != nil {
		return nil, e
	}
	var owner User
	if e = db.First(&owner, "id = ?", team.OwnerID).Error; e != nil {
		return nil, e
	}
	members := []Member{{UserID: owner.ID, Email: owner.Email, DisplayName: owner.DisplayName, Role: "owner"}}
	others := []Member{}
	e = db.Table("team_members m").Select("m.user_id,u.email,u.display_name,m.role").Joins("JOIN app_users u ON u.id=m.user_id AND u.disabled_at IS NULL").Where("m.team_id = ?", id).Order("m.created_at,m.user_id").Scan(&others).Error
	return append(members, others...), e
}
func (r *Workbench) UpdateTeamMember(ctx context.Context, user, id uuid.UUID, email, role string) error {
	if role != "editor" && role != "viewer" {
		return domain.Invalid("成员角色必须为 editor 或 viewer")
	}
	return r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		team, e := teamAccess(tx, user, id, false, true)
		if e != nil {
			return e
		}
		if team.OwnerID != user {
			return domain.NotFound()
		}
		member, e := memberAccount(tx, email)
		if e != nil {
			return e
		}
		if team.OrganizationID != nil {
			var count int64
			if e = tx.Model(&OrganizationMember{}).Where("organization_id=? AND user_id=? AND status='suspended'", *team.OrganizationID, member.ID).Count(&count).Error; e != nil {
				return e
			}
			if count > 0 {
				return domain.Invalid("该组织成员已停用")
			}
		}
		if member.ID == team.OwnerID {
			return domain.Invalid("不能修改所有者角色")
		}
		var count int64
		if e = tx.Model(&TeamMember{}).Where("team_id = ? AND user_id <> ?", id, member.ID).Count(&count).Error; e != nil {
			return e
		}
		if count >= 200 {
			return domain.Invalid("每个团队最多添加 200 名成员")
		}
		return tx.Clauses(clause.OnConflict{Columns: []clause.Column{{Name: "team_id"}, {Name: "user_id"}}, DoUpdates: clause.Assignments(map[string]any{"role": role})}).Create(&TeamMember{TeamID: id, UserID: member.ID, Role: role, CreatedAt: time.Now().UTC()}).Error
	})
}
func (r *Workbench) RemoveTeamMember(ctx context.Context, user, id, member uuid.UUID) error {
	return r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		team, e := teamAccess(tx, user, id, false, true)
		if e != nil {
			return e
		}
		if member == team.OwnerID {
			return domain.Invalid("所有者不能退出团队")
		}
		if user != team.OwnerID && user != member {
			return domain.NotFound()
		}
		return tx.Where("team_id = ? AND user_id = ?", id, member).Delete(&TeamMember{}).Error
	})
}
func (r *Workbench) MoveFileTeam(ctx context.Context, user, fileID uuid.UUID, teamID *uuid.UUID) error {
	return r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if e := lockAccount(tx, user); e != nil {
			return e
		}
		if teamID != nil {
			team, e := teamAccess(tx, user, *teamID, false, true)
			if e != nil {
				return e
			}
			if team.OwnerID != user {
				return domain.Invalid("只能移动到自己拥有的团队")
			}
		}
		file, e := ownedFile(tx, user, fileID, true)
		if e != nil {
			return e
		}
		if (file.TeamID == nil && teamID == nil) || (file.TeamID != nil && teamID != nil && *file.TeamID == *teamID) {
			return nil
		}
		if e = tx.Model(&file).Updates(map[string]any{"team_id": teamID, "folder_id": nil, "updated_at": time.Now().UTC()}).Error; e != nil {
			return e
		}
		// Moving changes the audience; old per-file grants and public links are revoked.
		if e = tx.Where("file_id = ?", fileID).Delete(&FileMember{}).Error; e != nil {
			return e
		}
		if e = tx.Model(&FileShare{}).Where("file_id = ? AND revoked_at IS NULL", fileID).Update("revoked_at", time.Now().UTC()).Error; e != nil {
			return e
		}
		return audit(tx, user, fileID, "file.team_changed")
	})
}

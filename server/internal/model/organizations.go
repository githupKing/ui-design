package model

import (
	"context"
	"encoding/json"
	"errors"
	"example.com/design-workbench/server/internal/domain"
	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"time"
)

type Organization struct {
	ID, OwnerID, ClientRequestID uuid.UUID
	Name                         string
	CreatedAt, UpdatedAt         time.Time
	Role                         string `gorm:"->;-:migration"`
	MemberCount                  int64  `gorm:"->;-:migration"`
}
type OrganizationMember struct {
	OrganizationID, UserID uuid.UUID `gorm:"primaryKey"`
	Role, Status           string
	DepartmentID           *uuid.UUID
	CreatedAt              time.Time
}
type OrganizationDepartment struct {
	ID, OrganizationID uuid.UUID
	ParentID           *uuid.UUID
	Name               string
	CreatedAt          time.Time
}
type OrganizationAudit struct {
	ID, OrganizationID uuid.UUID
	ActorID            *uuid.UUID
	Action, Subject    string
	Metadata           json.RawMessage `gorm:"type:jsonb"`
	CreatedAt          time.Time
}
type OrgMemberView struct {
	UserID                           uuid.UUID
	Email, DisplayName, Role, Status string
	DepartmentID                     *uuid.UUID
}

func orgAccess(db *gorm.DB, user, id uuid.UUID, admin, lock bool) (Organization, error) {
	var org Organization
	if _, e := activeUser(db, user); e != nil {
		return org, e
	}
	q := db.Where("id=?", id)
	if lock {
		q = q.Clauses(clause.Locking{Strength: "UPDATE"})
	}
	if e := q.First(&org).Error; e != nil {
		if errors.Is(e, gorm.ErrRecordNotFound) {
			e = domain.NotFound()
		}
		return org, e
	}
	if org.OwnerID == user {
		org.Role = "owner"
		return org, nil
	}
	var m OrganizationMember
	if e := db.First(&m, "organization_id=? AND user_id=? AND status='active'", id, user).Error; e != nil {
		return org, domain.NotFound()
	}
	org.Role = m.Role
	if admin && m.Role != "admin" {
		return org, domain.NotFound()
	}
	return org, nil
}
func orgAudit(db *gorm.DB, org, actor uuid.UUID, action, subject string) error {
	event := OrganizationAudit{ID: uuid.New(), OrganizationID: org, ActorID: &actor, Action: action, Subject: subject, Metadata: json.RawMessage(`{}`), CreatedAt: time.Now().UTC()}
	if e := db.Create(&event).Error; e != nil {
		return e
	}
	return enqueueOrgWebhooks(db, event)
}

func (r *Workbench) Organizations(ctx context.Context, user uuid.UUID) ([]Organization, error) {
	db := r.DB.WithContext(ctx)
	if _, e := activeUser(db, user); e != nil {
		return nil, e
	}
	items := []Organization{}
	e := db.Select("organizations.*, CASE WHEN owner_id=? THEN 'owner' ELSE (SELECT role FROM organization_members WHERE organization_id=organizations.id AND user_id=?) END AS role, 1+(SELECT count(*) FROM organization_members WHERE organization_id=organizations.id AND status='active') AS member_count", user, user).Where("owner_id=? OR EXISTS(SELECT 1 FROM organization_members WHERE organization_id=organizations.id AND user_id=? AND status='active')", user, user).Order("created_at,id").Find(&items).Error
	return items, e
}
func (r *Workbench) CreateOrganization(ctx context.Context, user, request uuid.UUID, name string) (Organization, error) {
	var org Organization
	if !validTeamName(name) || request == uuid.Nil {
		return org, domain.Invalid("组织名称需要 1–120 个字符")
	}
	e := r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if e := lockAccount(tx, user); e != nil {
			return e
		}
		e := tx.First(&org, "owner_id=? AND client_request_id=?", user, request).Error
		if e == nil {
			if org.Name != name {
				return domain.ReusedKey()
			}
			return nil
		}
		if !errors.Is(e, gorm.ErrRecordNotFound) {
			return e
		}
		var count int64
		if e = tx.Model(&Organization{}).Where("owner_id=?", user).Count(&count).Error; e != nil {
			return e
		}
		if count >= 10 {
			return domain.Invalid("每个账号最多管理 10 个组织")
		}
		org = Organization{ID: uuid.New(), OwnerID: user, ClientRequestID: request, Name: name}
		if e = tx.Create(&org).Error; e != nil {
			return e
		}
		return orgAudit(tx, org.ID, user, "organization.created", org.ID.String())
	})
	org.Role = "owner"
	return org, e
}
func (r *Workbench) RenameOrganization(ctx context.Context, user, id uuid.UUID, name string) error {
	if !validTeamName(name) {
		return domain.Invalid("组织名称无效")
	}
	return r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if _, e := orgAccess(tx, user, id, true, true); e != nil {
			return e
		}
		if e := tx.Model(&Organization{}).Where("id=?", id).Updates(map[string]any{"name": name, "updated_at": time.Now().UTC()}).Error; e != nil {
			return e
		}
		return orgAudit(tx, id, user, "organization.renamed", id.String())
	})
}
func (r *Workbench) OrgMembers(ctx context.Context, user, id uuid.UUID) ([]OrgMemberView, error) {
	db := r.DB.WithContext(ctx)
	org, e := orgAccess(db, user, id, true, false)
	if e != nil {
		return nil, e
	}
	var owner User
	if e = db.First(&owner, "id=?", org.OwnerID).Error; e != nil {
		return nil, e
	}
	items := []OrgMemberView{}
	e = db.Table("organization_members m").Select("m.user_id,u.email,u.display_name,m.role,m.status,m.department_id").Joins("JOIN app_users u ON u.id=m.user_id").Where("m.organization_id=?", id).Order("m.created_at,m.user_id").Scan(&items).Error
	return append([]OrgMemberView{{UserID: owner.ID, Email: owner.Email, DisplayName: owner.DisplayName, Role: "owner", Status: "active"}}, items...), e
}
func (r *Workbench) UpdateOrgMember(ctx context.Context, user, id uuid.UUID, account, role, status string, department *uuid.UUID) error {
	if (role != "admin" && role != "member") || (status != "active" && status != "suspended") {
		return domain.Invalid("组织角色或成员状态无效")
	}
	return r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		org, e := orgAccess(tx, user, id, true, true)
		if e != nil {
			return e
		}
		member, e := memberAccount(tx, account)
		if e != nil {
			return e
		}
		if member.ID == org.OwnerID {
			return domain.Invalid("不能修改组织所有者")
		}
		if org.Role != "owner" {
			var old OrganizationMember
			if role == "admin" {
				return domain.Invalid("仅所有者可以授权管理员")
			}
			e = tx.First(&old, "organization_id=? AND user_id=?", id, member.ID).Error
			if e == nil && old.Role == "admin" {
				return domain.Invalid("仅所有者可以修改管理员")
			}
			if e != nil && !errors.Is(e, gorm.ErrRecordNotFound) {
				return e
			}
		}
		if department != nil {
			var d OrganizationDepartment
			if e = tx.First(&d, "id=? AND organization_id=?", *department, id).Error; e != nil {
				return domain.Invalid("部门不存在")
			}
		}
		var count int64
		if e = tx.Model(&OrganizationMember{}).Where("organization_id=? AND user_id<>?", id, member.ID).Count(&count).Error; e != nil {
			return e
		}
		if count >= 2000 {
			return domain.Invalid("组织最多 2000 名成员")
		}
		if e = tx.Clauses(clause.OnConflict{Columns: []clause.Column{{Name: "organization_id"}, {Name: "user_id"}}, DoUpdates: clause.Assignments(map[string]any{"role": role, "status": status, "department_id": department})}).Create(&OrganizationMember{OrganizationID: id, UserID: member.ID, Role: role, Status: status, DepartmentID: department}).Error; e != nil {
			return e
		}
		if status == "suspended" {
			if e = tx.Where("user_id=? AND team_id IN (SELECT id FROM teams WHERE organization_id=?)", member.ID, id).Delete(&TeamMember{}).Error; e != nil {
				return e
			}
			if e = tx.Model(&AuthSession{}).Where("user_id=? AND sso_provider_id IN(SELECT id FROM sso_providers WHERE organization_id=?) AND revoked_at IS NULL", member.ID, id).Update("revoked_at", time.Now().UTC()).Error; e != nil {
				return e
			}
		}
		return orgAudit(tx, id, user, "member."+status+"."+role, member.ID.String())
	})
}
func (r *Workbench) OrgDepartments(ctx context.Context, user, id uuid.UUID) ([]OrganizationDepartment, error) {
	db := r.DB.WithContext(ctx)
	if _, e := orgAccess(db, user, id, false, false); e != nil {
		return nil, e
	}
	items := []OrganizationDepartment{}
	e := db.Where("organization_id=?", id).Order("created_at,id").Find(&items).Error
	return items, e
}
func (r *Workbench) SaveDepartment(ctx context.Context, user, orgID, id uuid.UUID, parent *uuid.UUID, name string) error {
	if !validTeamName(name) || id == uuid.Nil {
		return domain.Invalid("部门信息无效")
	}
	return r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if _, e := orgAccess(tx, user, orgID, true, true); e != nil {
			return e
		}
		var old OrganizationDepartment
		e := tx.First(&old, "id=?", id).Error
		if e == nil && old.OrganizationID != orgID {
			return domain.NotFound()
		}
		if e != nil && !errors.Is(e, gorm.ErrRecordNotFound) {
			return e
		}
		all := []OrganizationDepartment{}
		if e = tx.Where("organization_id=?", orgID).Find(&all).Error; e != nil {
			return e
		}
		if len(all) >= 200 && old.ID == uuid.Nil {
			return domain.Invalid("组织最多 200 个部门")
		}
		parents := map[uuid.UUID]*uuid.UUID{}
		for _, d := range all {
			parents[d.ID] = d.ParentID
		}
		parents[id] = parent
		for child := range parents {
			seen := map[uuid.UUID]bool{}
			p := &child
			for depth := 0; p != nil; depth++ {
				if seen[*p] || depth >= 8 {
					return domain.Invalid("部门不能循环引用，最多 8 层")
				}
				seen[*p] = true
				next, ok := parents[*p]
				if !ok {
					return domain.Invalid("上级部门不存在")
				}
				p = next
			}
		}
		d := OrganizationDepartment{ID: id, OrganizationID: orgID, ParentID: parent, Name: name}
		if e = tx.Clauses(clause.OnConflict{Columns: []clause.Column{{Name: "id"}}, DoUpdates: clause.Assignments(map[string]any{"parent_id": parent, "name": name})}).Create(&d).Error; e != nil {
			return e
		}
		return orgAudit(tx, orgID, user, "department.saved", id.String())
	})
}
func (r *Workbench) DeleteDepartment(ctx context.Context, user, orgID, id uuid.UUID) error {
	return r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if _, e := orgAccess(tx, user, orgID, true, true); e != nil {
			return e
		}
		var count int64
		if e := tx.Model(&OrganizationDepartment{}).Where("organization_id=? AND parent_id=?", orgID, id).Count(&count).Error; e != nil {
			return e
		}
		if count > 0 {
			return domain.Invalid("请先移动子部门")
		}
		if e := tx.Where("organization_id=? AND id=?", orgID, id).Delete(&OrganizationDepartment{}).Error; e != nil {
			return e
		}
		return orgAudit(tx, orgID, user, "department.deleted", id.String())
	})
}
func (r *Workbench) SetTeamOrganization(ctx context.Context, user, teamID uuid.UUID, orgID *uuid.UUID) error {
	return r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if e := lockAccount(tx, user); e != nil {
			return e
		}
		if orgID != nil {
			org, e := orgAccess(tx, user, *orgID, true, true)
			if e != nil {
				return e
			}
			if org.OwnerID != user {
				return domain.Invalid("团队和组织必须属于同一所有者")
			}
		}
		team, e := teamAccess(tx, user, teamID, false, true)
		if e != nil {
			return e
		}
		if team.OwnerID != user {
			return domain.NotFound()
		}
		old := team.OrganizationID
		if (old == nil && orgID == nil) || (old != nil && orgID != nil && *old == *orgID) {
			return nil
		}
		if e = tx.Model(&Team{}).Where("id=?", teamID).Update("organization_id", orgID).Error; e != nil {
			return e
		}
		if old != nil {
			if e = tx.Where("organization_id=? AND file_id IN(SELECT id FROM design_files WHERE team_id=?)", *old, teamID).Delete(&LibraryAudience{}).Error; e != nil {
				return e
			}
			if e = orgAudit(tx, *old, user, "team.detached", teamID.String()); e != nil {
				return e
			}
		}
		if orgID != nil {
			return orgAudit(tx, *orgID, user, "team.attached", teamID.String())
		}
		return nil
	})
}
func (r *Workbench) OrgAudit(ctx context.Context, user, id uuid.UUID, page int) ([]OrganizationAudit, int64, error) {
	db := r.DB.WithContext(ctx)
	if _, e := orgAccess(db, user, id, true, false); e != nil {
		return nil, 0, e
	}
	q := db.Model(&OrganizationAudit{}).Where("organization_id=?", id)
	var total int64
	if e := q.Count(&total).Error; e != nil {
		return nil, 0, e
	}
	items := []OrganizationAudit{}
	e := q.Order("created_at DESC,id").Limit(50).Offset((max(1, page) - 1) * 50).Find(&items).Error
	return items, total, e
}

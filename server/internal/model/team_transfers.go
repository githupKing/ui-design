package model

import (
	"context"
	"encoding/json"
	"errors"
	"example.com/design-workbench/server/internal/domain"
	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"sort"
	"time"
)

type TeamTransfer struct {
	ID                                            uuid.UUID `gorm:"type:uuid;primaryKey"`
	TeamID, FromUserID, ToUserID, ClientRequestID uuid.UUID
	Status                                        string
	CreatedAt, ExpiresAt                          time.Time
	DecidedAt                                     *time.Time
	TeamName, FromName, ToName                    string `gorm:"->;-:migration"`
}

func transferQuery(db *gorm.DB) *gorm.DB {
	return db.Model(&TeamTransfer{}).Select("team_transfers.*,t.name AS team_name,f.display_name AS from_name,u.display_name AS to_name").Joins("JOIN teams t ON t.id=team_transfers.team_id").Joins("JOIN app_users f ON f.id=team_transfers.from_user_id").Joins("JOIN app_users u ON u.id=team_transfers.to_user_id")
}
func transferState(t TeamTransfer) TeamTransfer {
	if t.Status == "pending" && !t.ExpiresAt.After(time.Now()) {
		t.Status = "expired"
	}
	return t
}
func (r *Workbench) TeamTransfers(ctx context.Context, user uuid.UUID) ([]TeamTransfer, error) {
	db := r.DB.WithContext(ctx)
	if _, e := activeUser(db, user); e != nil {
		return nil, e
	}
	items := []TeamTransfer{}
	e := transferQuery(db).Where("from_user_id = ? OR to_user_id = ?", user, user).Order("CASE WHEN team_transfers.status = 'pending' AND team_transfers.expires_at > CURRENT_TIMESTAMP THEN 0 ELSE 1 END,team_transfers.created_at DESC,team_transfers.id").Limit(100).Find(&items).Error
	for i := range items {
		items[i] = transferState(items[i])
	}
	return items, e
}
func (r *Workbench) TeamTransfer(ctx context.Context, user, id uuid.UUID) (TeamTransfer, error) {
	var item TeamTransfer
	if _, e := activeUser(r.DB.WithContext(ctx), user); e != nil {
		return item, e
	}
	e := transferQuery(r.DB.WithContext(ctx)).Where("team_transfers.id = ? AND (from_user_id = ? OR to_user_id = ?)", id, user, user).First(&item).Error
	if errors.Is(e, gorm.ErrRecordNotFound) {
		e = domain.NotFound()
	}
	return transferState(item), e
}
func (r *Workbench) CreateTeamTransfer(ctx context.Context, user, teamID, target, request uuid.UUID) (TeamTransfer, error) {
	var item TeamTransfer
	if user == target {
		return item, domain.Invalid("请选择另一位团队成员")
	}
	e := r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if e := lockAccount(tx, user); e != nil {
			return e
		}
		existing := tx.Where("from_user_id = ? AND client_request_id = ?", user, request).First(&item).Error
		if existing == nil {
			if item.TeamID != teamID || item.ToUserID != target {
				return domain.ReusedKey()
			}
			return nil
		}
		if !errors.Is(existing, gorm.ErrRecordNotFound) {
			return existing
		}
		team, e := teamAccess(tx, user, teamID, false, true)
		if e != nil {
			return e
		}
		if team.OwnerID != user {
			return domain.NotFound()
		}
		member, e := teamAccess(tx, target, teamID, false, false)
		if e != nil {
			return domain.Invalid("接收方必须是有效团队成员")
		}
		if member.Role == "owner" {
			return domain.Invalid("不能转让给自己")
		}
		now := time.Now().UTC()
		if e := tx.Model(&TeamTransfer{}).Where("team_id = ? AND status = 'pending' AND expires_at <= ?", teamID, now).Updates(map[string]any{"status": "expired", "decided_at": now}).Error; e != nil {
			return e
		}
		var count int64
		if e := tx.Model(&TeamTransfer{}).Where("team_id = ? AND status = 'pending'", teamID).Count(&count).Error; e != nil {
			return e
		}
		if count > 0 {
			return domain.Invalid("该团队已有待确认转让，请先取消或等待处理")
		}
		item = TeamTransfer{ID: uuid.New(), TeamID: teamID, FromUserID: user, ToUserID: target, ClientRequestID: request, Status: "pending", CreatedAt: now, ExpiresAt: now.Add(24 * time.Hour)}
		if e := tx.Create(&item).Error; e != nil {
			return e
		}
		return auditTransfer(tx, user, item, "team.transfer_requested")
	})
	if e != nil {
		return item, e
	}
	return r.TeamTransfer(ctx, user, item.ID)
}
func auditTransfer(tx *gorm.DB, actor uuid.UUID, item TeamTransfer, action string) error {
	metadata, _ := json.Marshal(map[string]string{"teamId": item.TeamID.String(), "transferId": item.ID.String(), "fromUserId": item.FromUserID.String(), "toUserId": item.ToUserID.String()})
	return tx.Create(&AuditEvent{ID: uuid.New(), ActorUserID: &actor, Action: action, RequestID: item.ID.String(), Metadata: metadata}).Error
}
func (r *Workbench) DecideTeamTransfer(ctx context.Context, user, id uuid.UUID, decision string) (TeamTransfer, error) {
	initial, e := r.TeamTransfer(ctx, user, id)
	if e != nil {
		return initial, e
	}
	if decision != "accept" && decision != "reject" && decision != "cancel" {
		return initial, domain.Invalid("转让操作无效")
	}
	if (decision == "cancel" && user != initial.FromUserID) || (decision != "cancel" && user != initial.ToUserID) {
		return initial, domain.NotFound()
	}
	status := map[string]string{"accept": "accepted", "reject": "rejected", "cancel": "cancelled"}[decision]
	e = r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		// Same global order as purchases and file creation: accounts, team, transfer, files.
		ids := []uuid.UUID{initial.FromUserID, initial.ToUserID}
		sort.Slice(ids, func(i, j int) bool { return ids[i].String() < ids[j].String() })
		for _, id := range ids {
			var account User
			if e := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&account, "id = ?", id).Error; e != nil {
				return e
			}
			// A disabled counterpart must not prevent the active actor from cancelling or rejecting.
			if account.DisabledAt != nil && (id == user || decision == "accept") {
				return domain.AuthRequired()
			}
		}
		var team Team
		if e := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&team, "id = ?", initial.TeamID).Error; e != nil {
			return domain.NotFound()
		}
		var item TeamTransfer
		if e := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&item, "id = ?", id).Error; e != nil {
			return e
		}
		if item.Status == status {
			return nil
		}
		if item.Status != "pending" || !item.ExpiresAt.After(time.Now()) {
			return domain.Invalid("该转让已处理或已过期")
		}
		if decision == "accept" {
			if team.OrganizationID != nil {
				return domain.Invalid("请先将团队移出组织，再转移所有权")
			}
			if team.OwnerID != item.FromUserID {
				return domain.Invalid("团队所有者已变化，请重新发起转让")
			}
			if _, e := teamAccess(tx, user, team.ID, false, false); e != nil {
				return domain.Invalid("你已不在该团队中，无法接收")
			}
			var sub AccountSubscription
			e := tx.First(&sub, "user_id = ?", user).Error
			if e != nil && !errors.Is(e, gorm.ErrRecordNotFound) {
				return e
			}
			plan, ok := FindPlan(sub.Plan)
			if !ok || !sub.ExpiresAt.After(time.Now()) {
				return &domain.Error{Status: 403, Code: "SUBSCRIPTION_REQUIRED", Message: "接收团队需要有效套餐"}
			}
			var count int64
			if e := tx.Model(&Team{}).Where("owner_id = ?", user).Count(&count).Error; e != nil {
				return e
			}
			if count >= plan.TeamLimit {
				return &domain.Error{Status: 409, Code: "TEAM_LIMIT", Message: "接收方的团队名额已满"}
			}
			// Lock every file (including trash) before changing ownership; scene versions stay unchanged.
			var files []DesignFile
			if e := tx.Clauses(clause.Locking{Strength: "UPDATE"}).Where("team_id = ?", team.ID).Order("id").Find(&files).Error; e != nil {
				return e
			}
			if e := tx.Where("team_id = ? AND user_id = ?", team.ID, user).Delete(&TeamMember{}).Error; e != nil {
				return e
			}
			if e := tx.Clauses(clause.OnConflict{Columns: []clause.Column{{Name: "team_id"}, {Name: "user_id"}}, DoUpdates: clause.Assignments(map[string]any{"role": "editor"})}).Create(&TeamMember{TeamID: team.ID, UserID: item.FromUserID, Role: "editor", CreatedAt: time.Now().UTC()}).Error; e != nil {
				return e
			}
			if e := tx.Model(&team).Updates(map[string]any{"owner_id": user, "updated_at": time.Now().UTC()}).Error; e != nil {
				return e
			}
			fileIDs := make([]uuid.UUID, 0, len(files))
			for _, f := range files {
				fileIDs = append(fileIDs, f.ID)
			}
			if len(fileIDs) > 0 {
				if e := tx.Model(&DesignFile{}).Where("id IN ?", fileIDs).Updates(map[string]any{"owner_id": user, "folder_id": nil}).Error; e != nil {
					return e
				}
				if e := tx.Model(&FileShare{}).Where("file_id IN ? AND revoked_at IS NULL", fileIDs).Update("revoked_at", time.Now().UTC()).Error; e != nil {
					return e
				}
			}
		}
		if e := tx.Model(&item).Updates(map[string]any{"status": status, "decided_at": time.Now().UTC()}).Error; e != nil {
			return e
		}
		return auditTransfer(tx, user, item, "team.transfer_"+status)
	})
	if e != nil {
		return initial, e
	}
	return r.TeamTransfer(ctx, user, id)
}

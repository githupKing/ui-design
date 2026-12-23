package model

import (
	"bytes"
	"context"
	"database/sql"
	"time"

	"example.com/design-workbench/server/internal/domain"
	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type FileHandoff struct {
	FileID                          uuid.UUID `gorm:"type:uuid;primaryKey"`
	NodeID                          string    `gorm:"primaryKey"`
	PageID, NodeName, Status        string
	AssigneeID                      *uuid.UUID
	DueDate, Revision, BaselineHash string
	BaselineVersion, SeenVersion    int64
	Changed                         bool
	BaselineAvailable               bool `gorm:"-"`
}

func (FileHandoff) TableName() string { return "file_handoffs" }

type DesignNotification struct {
	ID, UserID, FileID                   uuid.UUID
	ActorID                              *uuid.UUID
	NodeID, PageID, Kind, Content        string
	EventVersion, FromVersion, ToVersion int64
	ReadAt                               *time.Time
	CreatedAt                            time.Time
}

func (DesignNotification) TableName() string { return "design_notifications" }

func developmentMembers(tx *gorm.DB, file DesignFile) (map[uuid.UUID]bool, error) {
	allowed := map[uuid.UUID]bool{file.OwnerID: true}
	var ids []uuid.UUID
	query := tx.Table("file_members m").Select("m.user_id").Joins("JOIN app_users u ON u.id=m.user_id AND u.disabled_at IS NULL").Where("m.file_id=?", file.ID)
	if file.TeamID != nil {
		query = tx.Table("team_members m").Select("m.user_id").Joins("JOIN app_users u ON u.id=m.user_id AND u.disabled_at IS NULL").Where("m.team_id=?", *file.TeamID)
	}
	if err := query.Scan(&ids).Error; err != nil {
		return nil, err
	}
	for _, id := range ids {
		allowed[id] = true
	}
	return allowed, nil
}

// Runs in the same locked-file transaction as version creation. A repeated receipt,
// metadata-only save, or acknowledged notification cannot cause duplicate alerts.
func syncDevelopment(tx *gorm.DB, file DesignFile, actor uuid.UUID) error {
	var existing []FileHandoff
	if err := tx.Where("file_id=?", file.ID).Find(&existing).Error; err != nil {
		return err
	}
	if len(existing) == 0 && !bytes.Contains(file.Scene, []byte(`"development`)) {
		return nil
	}
	if len(existing) > 0 {
		seen := true
		for _, row := range existing {
			if row.SeenVersion < file.CurrentVersion {
				seen = false
				break
			}
		}
		if seen {
			return nil
		}
	}
	graph, err := domain.DevelopmentGraph(file.Scene)
	if err != nil {
		return err
	}
	allowed, err := developmentMembers(tx, file)
	if err != nil {
		return err
	}
	old := map[string]FileHandoff{}
	for _, row := range existing {
		old[row.NodeID] = row
	}
	notify := func(row FileHandoff, kind string, event, from int64, content string, targets map[uuid.UUID]bool) error {
		for target := range targets {
			if target == actor || !allowed[target] {
				continue
			}
			notice := DesignNotification{ID: uuid.New(), UserID: target, FileID: file.ID, ActorID: &actor, NodeID: row.NodeID, PageID: row.PageID, Kind: kind, Content: content, EventVersion: event, FromVersion: from, ToVersion: file.CurrentVersion, CreatedAt: time.Now().UTC()}
			if e := tx.Clauses(clause.OnConflict{Columns: []clause.Column{{Name: "user_id"}, {Name: "file_id"}, {Name: "node_id"}, {Name: "kind"}, {Name: "event_version"}}, DoUpdates: clause.AssignmentColumns([]string{"to_version", "content"})}).Create(&notice).Error; e != nil {
				return e
			}
		}
		return nil
	}
	for id, n := range graph {
		previous, had := old[id]
		row := previous
		row.FileID = file.ID
		row.NodeID = id
		row.NodeName = n.Name
		row.PageID = n.PageID
		row.Status = n.Status
		row.DueDate = n.DueDate
		row.Revision = n.Revision
		row.SeenVersion = file.CurrentVersion
		row.AssigneeID = nil
		if n.Assignee != "" {
			assignee, e := uuid.Parse(n.Assignee)
			if e != nil {
				return domain.Invalid("负责人账号无效")
			}
			if (previous.AssigneeID == nil || *previous.AssigneeID != assignee) && !allowed[assignee] {
				return domain.Invalid("只能指定当前文件的成员负责")
			}
			row.AssigneeID = &assignee
		}
		recipients := allowed
		if row.AssigneeID != nil {
			recipients = map[uuid.UUID]bool{*row.AssigneeID: true, file.OwnerID: true}
		}
		if row.AssigneeID != nil && (previous.AssigneeID == nil || *previous.AssigneeID != *row.AssigneeID) {
			if err = notify(row, "handoff_assigned", file.CurrentVersion, file.CurrentVersion, "你被指定负责「"+n.Name+"」", map[uuid.UUID]bool{*row.AssigneeID: true}); err != nil {
				return err
			}
		}
		if n.Status == "ready" || n.Status == "done" {
			reset := !had || previous.Status != n.Status || previous.Revision != n.Revision || previous.BaselineHash == ""
			if reset {
				row.BaselineHash = n.Fingerprint
				row.BaselineVersion = file.CurrentVersion
				row.Changed = false
				// Backfill of pre-existing metadata has no separate notification audience.
				if n.Revision != "" {
					if err = notify(row, "handoff_ready", file.CurrentVersion, file.CurrentVersion, "「"+n.Name+"」已确认交付版本", recipients); err != nil {
						return err
					}
				}
			} else {
				row.Changed = n.Fingerprint != row.BaselineHash
				if row.Changed {
					if err = notify(row, "design_changed", row.BaselineVersion, row.BaselineVersion, "「"+n.Name+"」在交付后有设计变更", recipients); err != nil {
						return err
					}
				}
			}
		} else {
			row.BaselineHash = ""
			row.BaselineVersion = 0
			row.Changed = false
		}
		if err = tx.Clauses(clause.OnConflict{UpdateAll: true}).Create(&row).Error; err != nil {
			return err
		}
		delete(old, id)
	}
	for id, row := range old {
		if row.BaselineVersion > 0 {
			targets := allowed
			if row.AssigneeID != nil {
				targets = map[uuid.UUID]bool{*row.AssigneeID: true, file.OwnerID: true}
			}
			if err = notify(row, "design_changed", row.BaselineVersion, row.BaselineVersion, "「"+row.NodeName+"」已删除或取消交付标记", targets); err != nil {
				return err
			}
		}
		if err = tx.Where("file_id=? AND node_id=?", file.ID, id).Delete(&FileHandoff{}).Error; err != nil {
			return err
		}
	}
	return nil
}

func (r *Workbench) Handoffs(ctx context.Context, user, fileID uuid.UUID) ([]FileHandoff, int64, error) {
	items := []FileHandoff{}
	var version int64
	err := r.DB.WithContext(ctx).Transaction(func(db *gorm.DB) error {
		file, err := accessibleFile(db, user, fileID, false, false)
		if err != nil {
			return err
		}
		if err = db.Where("file_id=?", fileID).Order("node_id").Find(&items).Error; err != nil {
			return err
		}
		var versions []int64
		if err = db.Model(&FileVersion{}).Where("file_id=?", fileID).Pluck("version", &versions).Error; err != nil {
			return err
		}
		available := map[int64]bool{file.CurrentVersion: true}
		for _, v := range versions {
			available[v] = true
		}
		for i := range items {
			items[i].BaselineAvailable = available[items[i].BaselineVersion]
		}
		version = file.CurrentVersion
		return nil
	}, &sql.TxOptions{Isolation: sql.LevelRepeatableRead, ReadOnly: true})
	return items, version, err
}

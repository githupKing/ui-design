package model

import (
	"context"
	"example.com/design-workbench/server/internal/domain"
	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"time"
)

// Review only the current public submission. Private versions stay owner-only.
func (r *Workbench) AdminPlugin(ctx context.Context, id uuid.UUID) (p DesignPlugin, v PluginVersion, err error) {
	db := r.DB.WithContext(ctx)
	if db.First(&p, "id=? AND scope='public'", id).Error != nil {
		return p, v, domain.NotFound()
	}
	if db.First(&v, "plugin_id=? AND version=?", p.ID, p.CurrentVersion).Error != nil {
		return p, v, domain.NotFound()
	}
	return p, v, nil
}

func reviewable(db *gorm.DB) *gorm.DB {
	return db.Model(&CommunityResource{}).Where("review_status <> 'draft' AND EXISTS(SELECT 1 FROM design_files f WHERE f.id=community_resources.file_id AND f.deleted_at IS NULL) AND EXISTS(SELECT 1 FROM app_users u WHERE u.id=community_resources.owner_id AND u.disabled_at IS NULL)")
}

func (r *Workbench) AdminCommunity(ctx context.Context, status string, page, size int) ([]CommunityResource, int64, error) {
	if status == "" {
		status = "pending"
	}
	if status != "pending" && status != "approved" && status != "rejected" {
		return nil, 0, domain.Invalid("审核状态无效")
	}
	q := reviewable(r.DB.WithContext(ctx)).Where("review_status=?", status)
	var total int64
	if err := q.Count(&total).Error; err != nil {
		return nil, 0, err
	}
	var items []CommunityResource
	err := q.Select("id,owner_id,file_id,review_status,review_note,submission_id,title,description,license,thumbnail,tags,version,published,(SELECT display_name FROM app_users WHERE id=owner_id) AS author").Order("updated_at DESC,id").Limit(size).Offset((page - 1) * size).Find(&items).Error
	return items, total, err
}

func (r *Workbench) AdminReviewCommunity(ctx context.Context, admin, id, submission uuid.UUID, decision, note string) (CommunityResource, error) {
	var item CommunityResource
	if submission == uuid.Nil || admin == uuid.Nil || (decision != "approve" && decision != "reject") || len([]rune(note)) > 1000 {
		return item, domain.Invalid("无效的审核请求")
	}
	err := r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if err := reviewable(tx).Clauses(clause.Locking{Strength: "UPDATE"}).First(&item, "id=?", id).Error; err != nil {
			return domain.NotFound()
		}
		if item.ReviewStatus != "pending" || item.SubmissionID == nil || *item.SubmissionID != submission {
			return domain.Conflict(item.Version)
		}
		status := "rejected"
		if decision == "approve" {
			status = "approved"
		}
		now := time.Now().UTC()
		if err := tx.Model(&item).Updates(map[string]any{"review_status": status, "review_note": note, "reviewed_by": admin, "reviewed_at": now, "published": decision == "approve", "updated_at": now}).Error; err != nil {
			return err
		}
		return tx.Table("community_reviews").Create(map[string]any{"submission_id": submission, "resource_id": id, "reviewer_id": admin, "version": item.Version, "decision": decision, "note": note}).Error
	})
	return item, err
}

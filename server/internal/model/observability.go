package model

import (
	"context"
	"time"

	"github.com/google/uuid"
)

type ClientErrorReport struct {
	ID             uuid.UUID `gorm:"type:uuid;primaryKey"`
	Source         string
	At             string
	URL            string
	Message        string
	Stack          string
	ComponentStack string
	CreatedAt      time.Time
}

func (ClientErrorReport) TableName() string { return "client_error_reports" }

func (r *Workbench) RecordClientError(ctx context.Context, report ClientErrorReport) error {
	return r.DB.WithContext(ctx).Create(&report).Error
}

func (r *Workbench) ClientErrors(ctx context.Context, limit int) ([]ClientErrorReport, error) {
	if limit <= 0 || limit > 500 {
		limit = 100
	}
	items := []ClientErrorReport{}
	e := r.DB.WithContext(ctx).Order("created_at DESC").Limit(limit).Find(&items).Error
	return items, e
}


package model

import (
	"encoding/json"
	"time"

	"github.com/google/uuid"
)

// The versioned SQL migrations remain authoritative for CHECK constraints and indexes.
// These GORM mappings do not run AutoMigrate on application startup.
type User struct {
	Phone            *string
	ID               uuid.UUID `gorm:"type:uuid;primaryKey"`
	Email            string
	PasswordHash     string
	RecoveryHash     []byte
	EmailVerifiedAt  *time.Time
	NotificationMail bool
	DisplayName      string
	DisabledAt       *time.Time
	CreatedAt        time.Time
}

func (User) TableName() string { return "app_users" }

type DesignFile struct {
	TeamID            *uuid.UUID `gorm:"type:uuid"`
	CreatedBy         *uuid.UUID `gorm:"type:uuid"`
	FolderID          *uuid.UUID `gorm:"type:uuid"`
	Thumbnail         string
	ThumbnailVersion  int64
	Role              string    `gorm:"column:role;->;-:migration"`
	ID                uuid.UUID `gorm:"type:uuid;primaryKey"`
	OwnerID           uuid.UUID `gorm:"type:uuid"`
	ClientRequestID   uuid.UUID `gorm:"type:uuid"`
	CreateRequestName string
	Name              string
	CurrentVersion    int64
	Scene             json.RawMessage `gorm:"type:jsonb"`
	CreatedAt         time.Time
	UpdatedAt         time.Time
	DeletedAt         *time.Time
}

func (DesignFile) TableName() string { return "design_files" }

type SaveRequest struct {
	FileID        uuid.UUID `gorm:"type:uuid;primaryKey"`
	MutationID    uuid.UUID `gorm:"type:uuid;primaryKey"`
	RequestHash   []byte
	BaseVersion   int64
	ResultVersion int64
	SavedAt       time.Time
}

func (SaveRequest) TableName() string { return "file_save_requests" }

type FileAsset struct {
	ID              uuid.UUID `gorm:"type:uuid;primaryKey"`
	FileID          uuid.UUID `gorm:"type:uuid"`
	UploadObjectKey string
	ObjectKey       string
	ContentType     string
	ExpectedSize    int64
	ExpectedSHA256  []byte `gorm:"column:expected_sha256"`
	ActualSize      *int64
	ActualSHA256    []byte `gorm:"column:actual_sha256"`
	Width           *int
	Height          *int
	State           string
	CreatedAt       time.Time
	ReadyAt         *time.Time
}

func (FileAsset) TableName() string { return "file_assets" }

type FileShare struct {
	DisableCopy, DisableDownload bool
	ReleaseVersion               int64     `gorm:"->;-:migration"`
	RootID                       string    `gorm:"->;-:migration"`
	RootName                     string    `gorm:"->;-:migration"`
	Note                         string    `gorm:"->;-:migration"`
	ID                           uuid.UUID `gorm:"type:uuid;primaryKey"`
	FileID                       uuid.UUID `gorm:"type:uuid"`
	CreatedBy                    uuid.UUID `gorm:"type:uuid"`
	TokenHash                    []byte
	CreatedAt                    time.Time
	ExpiresAt                    time.Time
	RevokedAt                    *time.Time
}

func (FileShare) TableName() string { return "file_shares" }

type AuditEvent struct {
	ID          uuid.UUID  `gorm:"type:uuid;primaryKey"`
	ActorUserID *uuid.UUID `gorm:"type:uuid"`
	FileID      *uuid.UUID `gorm:"type:uuid"`
	Action      string
	RequestID   string
	Metadata    json.RawMessage `gorm:"type:jsonb"`
	CreatedAt   time.Time
}

func (AuditEvent) TableName() string { return "audit_events" }

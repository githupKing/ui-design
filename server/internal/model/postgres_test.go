package model

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"testing"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

func TestPostgresIntegration(t *testing.T) {
	dsn := os.Getenv("DESIGN_TEST_POSTGRES_DSN")
	if dsn == "" {
		t.Skip("set DESIGN_TEST_POSTGRES_DSN for the isolated test database")
	}
	db, err := OpenPostgres(dsn, 2, 1)
	if err != nil {
		t.Fatal("open database:", err)
	}
	defer db.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := db.Ready(ctx); err != nil {
		t.Fatal("readiness:", err)
	}
	id := uuid.New()
	rollback := errors.New("test rollback")
	err = db.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		user := User{ID: id, Email: id.String() + "@example.test", PasswordHash: "test-only", DisplayName: "Integration test"}
		if err := tx.Create(&user).Error; err != nil {
			return err
		}
		file := DesignFile{ID: uuid.New(), OwnerID: id, ClientRequestID: uuid.New(), Name: "GORM round trip", CurrentVersion: 1, Scene: json.RawMessage(`{"schemaVersion":1}`)}
		if err := tx.Create(&file).Error; err != nil {
			return err
		}
		var saved DesignFile
		if err := tx.First(&saved, "id = ?", file.ID).Error; err != nil {
			return err
		}
		var scene map[string]int
		if err := json.Unmarshal(saved.Scene, &scene); err != nil {
			return err
		}
		if saved.OwnerID != id || scene["schemaVersion"] != 1 {
			return errors.New("GORM UUID/JSONB round trip mismatch")
		}
		return rollback
	})
	if !errors.Is(err, rollback) {
		t.Fatal("transaction:", err)
	}
	var count int64
	if err := db.DB.WithContext(ctx).Model(&User{}).Where("id = ?", id).Count(&count).Error; err != nil || count != 0 {
		t.Fatalf("rollback failed: count=%d, err=%v", count, err)
	}
	cancel()
	if err := db.Ready(ctx); err == nil {
		t.Fatal("canceled context was ignored")
	}
}

package model

import (
	"context"
	"encoding/json"
	"errors"
	"example.com/design-workbench/server/internal/domain"
	"github.com/google/uuid"
	"os"
	"testing"
	"time"
)

func TestShareIntegration(t *testing.T) {
	dsn := os.Getenv("DESIGN_TEST_POSTGRES_DSN")
	if dsn == "" {
		t.Skip("set DESIGN_TEST_POSTGRES_DSN")
	}
	db, err := OpenPostgres(dsn, 4, 1)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	r := Workbench{DB: db.DB}
	ctx := context.Background()
	owner, other := uuid.New(), uuid.New()
	for _, id := range []uuid.UUID{owner, other} {
		u := User{ID: id, Email: id.String() + "@share.test", DisplayName: "Share test", PasswordHash: "test-only"}
		if err = r.CreateUser(ctx, &u); err != nil {
			t.Fatal(err)
		}
	}
	defer func() {
		var ids []uuid.UUID
		db.DB.Model(&DesignFile{}).Where("owner_id IN ?", []uuid.UUID{owner, other}).Pluck("id", &ids)
		for _, table := range []string{"audit_events", "file_save_requests", "file_shares", "file_assets"} {
			db.DB.Table(table).Where("file_id IN ?", ids).Delete(nil)
		}
		db.DB.Where("owner_id IN ?", []uuid.UUID{owner, other}).Delete(&DesignFile{})
		db.DB.Where("id IN ?", []uuid.UUID{owner, other}).Delete(&User{})
	}()
	fail := func(err error) {
		t.Helper()
		var e *domain.Error
		if !errors.As(err, &e) || e.Status != 404 {
			t.Fatalf("expected inaccessible, got %v", err)
		}
	}
	file, err := r.CreateFile(ctx, owner, uuid.New(), "Shared")
	if err != nil {
		t.Fatal(err)
	}
	_, hash, err := domain.NewShareToken()
	if err != nil {
		t.Fatal(err)
	}
	share, err := r.CreateShare(ctx, owner, file.ID, hash, time.Now().Add(time.Hour))
	if err != nil {
		t.Fatal(err)
	}
	got, err := r.SharedFile(ctx, share.ID, hash)
	if err != nil || got.ID != file.ID {
		t.Fatal("valid share failed", err)
	}
	_, wrong, _ := domain.NewShareToken()
	_, err = r.SharedFile(ctx, share.ID, wrong)
	fail(err)
	_, err = r.CreateShare(ctx, other, file.ID, hash, time.Now().Add(time.Hour))
	fail(err)
	err = r.RevokeShare(ctx, other, file.ID, share.ID)
	fail(err)
	// A ready asset is still private until referenced by the saved document.
	asset := FileAsset{ID: uuid.New(), FileID: file.ID, UploadObjectKey: "pending/test/" + uuid.NewString(), ObjectKey: "ready/test/" + uuid.NewString(), ContentType: "image/png", ExpectedSize: 1, ExpectedSHA256: make([]byte, 32), State: "pending"}
	if err = r.InitAsset(ctx, owner, &asset); err != nil {
		t.Fatal(err)
	}
	size := int64(1)
	w, h := 1, 1
	asset.ActualSize = &size
	asset.ActualSHA256 = asset.ExpectedSHA256
	asset.Width = &w
	asset.Height = &h
	asset, err = r.ReadyAsset(ctx, owner, asset)
	if err != nil {
		t.Fatal(err)
	}
	_, err = r.SharedAsset(ctx, share.ID, file.ID, asset.ID, hash)
	fail(err)
	scene := json.RawMessage(`{"nodes":{"image":{"assetId":"` + asset.ID.String() + `"}}}`)
	if err = db.DB.Model(&DesignFile{}).Where("id = ?", file.ID).Update("scene", scene).Error; err != nil {
		t.Fatal(err)
	}
	if _, err = r.SharedAsset(ctx, share.ID, file.ID, asset.ID, hash); err != nil {
		t.Fatal(err)
	}
	_, err = r.SharedAsset(ctx, share.ID, uuid.New(), asset.ID, hash)
	fail(err)
	if err = db.DB.Model(&FileShare{}).Where("id = ?", share.ID).Updates(map[string]any{"created_at": time.Now().Add(-2 * time.Hour), "expires_at": time.Now().Add(-time.Hour)}).Error; err != nil {
		t.Fatal(err)
	}
	_, err = r.SharedFile(ctx, share.ID, hash)
	fail(err)
	db.DB.Model(&FileShare{}).Where("id = ?", share.ID).Update("expires_at", time.Now().Add(time.Hour))
	now := time.Now()
	db.DB.Model(&User{}).Where("id = ?", owner).Update("disabled_at", now)
	_, err = r.SharedFile(ctx, share.ID, hash)
	fail(err)
	db.DB.Model(&User{}).Where("id = ?", owner).Update("disabled_at", nil)
	if err = r.RevokeShare(ctx, owner, file.ID, share.ID); err != nil {
		t.Fatal(err)
	}
	if err = r.RevokeShare(ctx, owner, file.ID, share.ID); err != nil {
		t.Fatal(err)
	}
	_, err = r.SharedFile(ctx, share.ID, hash)
	fail(err)
	share, err = r.CreateShare(ctx, owner, file.ID, hash, time.Now().Add(time.Hour))
	if err != nil {
		t.Fatal(err)
	}
	if err = r.Delete(ctx, owner, file.ID); err != nil {
		t.Fatal(err)
	}
	_, err = r.SharedFile(ctx, share.ID, hash)
	fail(err)
}

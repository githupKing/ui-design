package model

import (
	"context"
	"encoding/json"
	"errors"
	"example.com/design-workbench/server/internal/domain"
	"github.com/google/uuid"
	"os"
	"sync"
	"testing"
	"time"
)

func TestWorkbenchIntegration(t *testing.T) {
	dsn := os.Getenv("DESIGN_TEST_POSTGRES_DSN")
	if dsn == "" {
		t.Skip("set DESIGN_TEST_POSTGRES_DSN for PostgreSQL integration tests")
	}
	db, err := OpenPostgres(dsn, 8, 2)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	r := Workbench{DB: db.DB}
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	owner, other := uuid.New(), uuid.New()
	for _, id := range []uuid.UUID{owner, other} {
		u := User{ID: id, Email: id.String() + "@integration.test", DisplayName: "Integration", PasswordHash: "test-only"}
		if err = r.CreateUser(ctx, &u); err != nil {
			t.Fatal(err)
		}
	}
	defer func() {
		// Only UUIDs created by this test are removed; real design files are untouched.
		var files []uuid.UUID
		db.DB.Model(&DesignFile{}).Where("owner_id IN ?", []uuid.UUID{owner, other}).Pluck("id", &files)
		for _, table := range []string{"audit_events", "file_save_requests", "file_assets", "file_shares"} {
			if err := db.DB.Table(table).Where("file_id IN ?", files).Delete(nil).Error; err != nil {
				t.Error(err)
			}
		}
		db.DB.Where("owner_id IN ?", []uuid.UUID{owner, other}).Delete(&DesignFile{})
		db.DB.Where("id IN ?", []uuid.UUID{owner, other}).Delete(&User{})
	}()
	checkCode := func(err error, code string) {
		t.Helper()
		var e *domain.Error
		if !errors.As(err, &e) || e.Code != code {
			t.Fatalf("wanted %s got %v", code, err)
		}
	}
	key := uuid.New()
	var wg sync.WaitGroup
	var results [2]DesignFile
	var errs [2]error
	for i := 0; i < 2; i++ {
		wg.Add(1)
		go func(i int) { defer wg.Done(); results[i], errs[i] = r.CreateFile(ctx, owner, key, "Original") }(i)
	}
	wg.Wait()
	if errs[0] != nil || errs[1] != nil || results[0].ID != results[1].ID {
		t.Fatalf("concurrent create: %v", errs)
	}
	file := results[0]
	renamed, err := r.Rename(ctx, owner, file.ID, "Renamed")
	if err != nil || renamed.CurrentVersion != 1 {
		t.Fatal("rename changed version", err)
	}
	retry, err := r.CreateFile(ctx, owner, key, "Original")
	if err != nil || retry.Name != "Renamed" || retry.ID != file.ID {
		t.Fatal("create replay after rename", err)
	}
	_, err = r.CreateFile(ctx, owner, key, "Changed")
	checkCode(err, "IDEMPOTENCY_KEY_REUSED")
	_, err = r.File(ctx, other, file.ID)
	checkCode(err, "NOT_FOUND")
	input := SaveInput{OwnerID: owner, FileID: file.ID, MutationID: uuid.New(), BaseVersion: 1, Scene: file.Scene}
	var receipts [2]SaveRequest
	for i := 0; i < 2; i++ {
		wg.Add(1)
		go func(i int) { defer wg.Done(); receipts[i], errs[i] = r.Save(ctx, input) }(i)
	}
	wg.Wait()
	if errs[0] != nil || errs[1] != nil || receipts[0].ResultVersion != 2 || receipts[1].ResultVersion != 2 {
		t.Fatalf("identical concurrent save: %v", errs)
	}
	altered := input
	altered.Scene = json.RawMessage(`{"schemaVersion":2}`)
	_, err = r.Save(ctx, altered)
	checkCode(err, "IDEMPOTENCY_KEY_REUSED")
	for i := 0; i < 2; i++ {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			p := input
			p.BaseVersion = 2
			p.MutationID = uuid.New()
			receipts[i], errs[i] = r.Save(ctx, p)
		}(i)
	}
	wg.Wait()
	successes := 0
	for _, e := range errs {
		if e == nil {
			successes++
		} else {
			checkCode(e, "VERSION_CONFLICT")
		}
	}
	if successes != 1 {
		t.Fatal("concurrent stale writes both succeeded")
	}
	original, err := r.Save(ctx, input)
	if err != nil || original.ResultVersion != 2 {
		t.Fatal("old receipt lost after a later save", err)
	}
	current, err := r.File(ctx, owner, file.ID)
	if err != nil || current.CurrentVersion != 3 {
		t.Fatal("wrong current version", err)
	}
	list, total, err := r.Files(ctx, other, 1, 20)
	if err != nil || total != 0 || len(list) != 0 {
		t.Fatal("foreign list leaked", err)
	}
	invalidAsset := input
	invalidAsset.BaseVersion = 3
	invalidAsset.MutationID = uuid.New()
	invalidAsset.Assets = []string{uuid.NewString()}
	_, err = r.Save(ctx, invalidAsset)
	checkCode(err, "ASSET_NOT_READY")
	current, _ = r.File(ctx, owner, file.ID)
	if current.CurrentVersion != 3 {
		t.Fatal("failed save changed version")
	}
	if err = r.Delete(ctx, owner, file.ID); err != nil {
		t.Fatal(err)
	}
	if err = r.Delete(ctx, owner, file.ID); err != nil {
		t.Fatal("delete not idempotent", err)
	}
	_, err = r.File(ctx, owner, file.ID)
	checkCode(err, "NOT_FOUND")
	_, err = r.Save(ctx, input)
	checkCode(err, "NOT_FOUND")
	list, total, err = r.Files(ctx, owner, 1, 20)
	if err != nil || total != 0 || len(list) != 0 {
		t.Fatal("deleted file visible", err)
	}
	now := time.Now()
	if err = db.DB.Model(&User{}).Where("id = ?", owner).Update("disabled_at", now).Error; err != nil {
		t.Fatal(err)
	}
	_, err = r.User(ctx, owner)
	checkCode(err, "AUTH_REQUIRED")
}

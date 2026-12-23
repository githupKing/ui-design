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
)

func TestCollaborationIntegration(t *testing.T) {
	dsn := os.Getenv("DESIGN_TEST_POSTGRES_DSN")
	if dsn == "" {
		t.Skip("set DESIGN_TEST_POSTGRES_DSN")
	}
	db, err := OpenPostgres(dsn, 8, 2)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	repo := Workbench{DB: db.DB}
	ctx := context.Background()
	users := []uuid.UUID{uuid.New(), uuid.New(), uuid.New(), uuid.New()}
	for _, id := range users {
		if err = repo.CreateUser(ctx, &User{ID: id, Email: id.String() + "@integration.test", DisplayName: "collaboration", PasswordHash: "test-only"}); err != nil {
			t.Fatal(err)
		}
	}
	var file DesignFile
	defer func() {
		for _, table := range []string{"audit_events", "file_save_requests", "file_operations", "file_members", "file_assets", "file_shares"} {
			db.DB.Table(table).Where("file_id = ?", file.ID).Delete(nil)
		}
		db.DB.Where("id = ?", file.ID).Delete(&DesignFile{})
		db.DB.Where("id IN ?", users).Delete(&User{})
	}()
	file, err = repo.CreateFile(ctx, users[0], uuid.New(), "collaborative fixture")
	if err != nil {
		t.Fatal(err)
	}
	fixture := os.Getenv("DESIGN_TEST_FIXTURE")
	if fixture == "" {
		fixture = "../../../contracts/sample.v2.document.json"
	}
	raw, err := os.ReadFile(fixture)
	if err != nil {
		t.Fatal(err)
	}
	validator, err := domain.NewSceneValidator(5242880, 10000, 32)
	if err != nil {
		t.Fatal(err)
	}
	if err = validator.ValidateStructure(raw); err != nil {
		t.Fatal("client/server schema mismatch", err)
	}
	if err = db.DB.Model(&file).Update("scene", json.RawMessage(raw)).Error; err != nil {
		t.Fatal(err)
	}
	for i, role := range []string{"editor", "editor", "viewer"} {
		if err = repo.AddMember(ctx, users[0], file.ID, users[i+1].String()+"@integration.test", role); err != nil {
			t.Fatal(err)
		}
	}
	for i, role := range []string{"owner", "editor", "editor", "viewer"} {
		unchanged, members, syncErr := repo.SyncFile(ctx, users[i], file.ID, 1)
		if syncErr != nil || unchanged.CurrentVersion != 1 || unchanged.Role != role || len(unchanged.Scene) != 0 || len(members) != 4 {
			t.Fatalf("unchanged sync must omit scene without losing permissions: role=%s bytes=%d members=%d err=%v", unchanged.Role, len(unchanged.Scene), len(members), syncErr)
		}
		changed, _, syncErr := repo.SyncFile(ctx, users[i], file.ID, 0)
		var scene, original any
		json.Unmarshal(changed.Scene, &scene)
		json.Unmarshal(raw, &original)
		actual, _ := json.Marshal(scene)
		want, _ := json.Marshal(original)
		if syncErr != nil || changed.CurrentVersion != 1 || string(actual) != string(want) {
			t.Fatal("changed sync must return the scene matching its version", syncErr)
		}
	}
	requireCode := func(err error, code string) {
		t.Helper()
		var de *domain.Error
		if !errors.As(err, &de) || de.Code != code {
			t.Fatalf("expected %s, got %v", code, err)
		}
	}
	files, total, err := repo.Files(ctx, users[1], 1, 20)
	if err != nil || total != 1 || files[0].Role != "editor" {
		t.Fatal("member list", total, err)
	}
	var doc map[string]any
	json.Unmarshal(raw, &doc)
	n := doc["nodes"].(map[string]any)["path_curve"].(map[string]any)
	inputs := []OperationsInput{}
	for i, key := range []string{"x", "y", "rotation"} {
		inputs = append(inputs, OperationsInput{UserID: users[i], FileID: file.ID, MutationID: uuid.New(), BaseVersion: 1, Changes: []domain.SceneChange{{Path: []string{"nodes", "path_curve", key}, HadBefore: true, Before: n[key], HasAfter: true, After: float64(50 + i)}}})
	}
	var wg sync.WaitGroup
	errs := make([]error, 3)
	for i := range inputs {
		wg.Add(1)
		go func(i int) { defer wg.Done(); _, _, errs[i] = repo.ApplyOperations(ctx, inputs[i], validator) }(i)
	}
	wg.Wait()
	for _, err := range errs {
		if err != nil {
			t.Fatal(err)
		}
	}
	result, _, err := repo.ApplyOperations(ctx, inputs[0], validator)
	if err != nil || result.CurrentVersion != 4 {
		t.Fatal("idempotent replay", err, result.CurrentVersion)
	}
	altered := inputs[0]
	altered.BaseVersion = 2
	_, _, err = repo.ApplyOperations(ctx, altered, validator)
	requireCode(err, "IDEMPOTENCY_KEY_REUSED")
	overlap := inputs[0]
	overlap.MutationID = uuid.New()
	overlap.Changes = append([]domain.SceneChange{}, overlap.Changes...)
	overlap.Changes[0].After = float64(999)
	_, _, err = repo.ApplyOperations(ctx, overlap, validator)
	requireCode(err, "VERSION_CONFLICT")
	viewer := inputs[0]
	viewer.UserID = users[3]
	viewer.MutationID = uuid.New()
	_, _, err = repo.ApplyOperations(ctx, viewer, validator)
	requireCode(err, "READ_ONLY")
	requireCode(repo.AddMember(ctx, users[1], file.ID, users[3].String()+"@integration.test", "editor"), "NOT_FOUND")
	if err = repo.RemoveMember(ctx, users[0], file.ID, users[1]); err != nil {
		t.Fatal(err)
	}
	_, err = repo.File(ctx, users[1], file.ID)
	requireCode(err, "NOT_FOUND")
	_, _, err = repo.SyncFile(ctx, users[1], file.ID, 4)
	requireCode(err, "NOT_FOUND")
	if err = repo.AddMember(ctx, users[0], file.ID, users[2].String()+"@integration.test", "viewer"); err != nil {
		t.Fatal(err)
	}
	downgraded, _, err := repo.SyncFile(ctx, users[2], file.ID, 4)
	if err != nil || downgraded.Role != "viewer" || len(downgraded.Scene) != 0 {
		t.Fatal("unchanged sync did not reflect role downgrade", err)
	}
	_, _, err = repo.ApplyOperations(ctx, inputs[1], validator)
	requireCode(err, "NOT_FOUND")
	malformed := inputs[0]
	malformed.MutationID = uuid.New()
	malformed.BaseVersion = 4
	malformed.Changes = []domain.SceneChange{{Path: []string{"nodes", "path_curve", "path"}, HadBefore: true, Before: n["path"], HasAfter: true, After: map[string]any{"contours": []any{}, "fillRule": "nonzero"}}}
	_, _, err = repo.ApplyOperations(ctx, malformed, validator)
	requireCode(err, "SCENE_INVALID")
	if err = repo.Delete(ctx, users[0], file.ID); err != nil {
		t.Fatal(err)
	}
	_, err = repo.File(ctx, users[2], file.ID)
	requireCode(err, "NOT_FOUND")
	_, _, err = repo.SyncFile(ctx, users[2], file.ID, 4)
	requireCode(err, "NOT_FOUND")
}

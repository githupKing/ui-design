package model

import (
	"context"
	"encoding/json"
	"errors"
	"example.com/design-workbench/server/internal/domain"
	"github.com/google/uuid"
	"os"
	"testing"
)

func TestHistoryFoldersIntegration(t *testing.T) {
	dsn := os.Getenv("DESIGN_TEST_POSTGRES_DSN")
	if dsn == "" {
		t.Skip("set DESIGN_TEST_POSTGRES_DSN")
	}
	db, err := OpenPostgres(dsn, 5, 2)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	r := Workbench{DB: db.DB}
	ctx := context.Background()
	owner, editor, viewer, other := uuid.New(), uuid.New(), uuid.New(), uuid.New()
	users := []uuid.UUID{owner, editor, viewer, other}
	for _, id := range users {
		if err = r.CreateUser(ctx, &User{ID: id, Email: id.String() + "@history.integration.test", PasswordHash: "test-only", DisplayName: "History test"}); err != nil {
			t.Fatal(err)
		}
	}
	defer func() {
		var ids []uuid.UUID
		db.DB.Model(&DesignFile{}).Where("owner_id IN ?", users).Pluck("id", &ids)
		for _, table := range []string{"audit_events", "file_save_requests", "file_assets", "file_shares"} {
			db.DB.Table(table).Where("file_id IN ?", ids).Delete(nil)
		}
		db.DB.Where("owner_id IN ?", users).Delete(&DesignFile{})
		db.DB.Exec("DELETE FROM design_folders WHERE owner_id IN ?", users)
		db.DB.Where("id IN ?", users).Delete(&User{})
	}()
	must := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	code := func(err error, want string) {
		t.Helper()
		var e *domain.Error
		if !errors.As(err, &e) || e.Code != want {
			t.Fatalf("wanted %s, got %v", want, err)
		}
	}
	folder, err := r.CreateFolder(ctx, owner, nil, "设计")
	must(err)
	foreign, err := r.CreateFolder(ctx, other, nil, "Other")
	must(err)
	child, err := r.CreateFolder(ctx, owner, &folder.ID, "Child")
	must(err)
	_, err = r.MoveFolder(ctx, owner, folder.ID, &child.ID)
	code(err, "VALIDATION_FAILED")
	_, err = r.MoveFolder(ctx, owner, folder.ID, &folder.ID)
	code(err, "VALIDATION_FAILED")
	_, err = r.MoveFolder(ctx, owner, folder.ID, &foreign.ID)
	code(err, "NOT_FOUND")
	_, err = r.MoveFolder(ctx, other, folder.ID, nil)
	code(err, "NOT_FOUND")
	_, err = r.MoveFolder(ctx, owner, child.ID, nil)
	must(err)
	_, err = r.MoveFolder(ctx, owner, child.ID, &folder.ID)
	must(err)
	parent := child.ID
	for i := 0; i < 6; i++ {
		next, e := r.CreateFolder(ctx, owner, &parent, "Deep")
		must(e)
		parent = next.ID
	}
	dest, err := r.CreateFolder(ctx, owner, nil, "Destination")
	must(err)
	_, err = r.MoveFolder(ctx, owner, folder.ID, &dest.ID)
	code(err, "VALIDATION_FAILED")
	// Empty-project deletion never deletes descendants or files.
	code(r.DeleteFolder(ctx, owner, folder.ID), "VALIDATION_FAILED")
	must(db.DB.Exec("DELETE FROM design_folders WHERE owner_id = ? AND id <> ?", owner, folder.ID).Error)
	file, err := r.CreateFile(ctx, owner, uuid.New(), "Search % literal")
	must(err)
	must(r.MoveFile(ctx, owner, file.ID, &folder.ID))
	code(r.MoveFile(ctx, owner, file.ID, &foreign.ID), "NOT_FOUND")
	files, total, err := r.Files(ctx, owner, 1, 20, FileFilter{Search: "%", FolderID: folder.ID.String()})
	must(err)
	if total != 1 || len(files) != 1 {
		t.Fatal("literal search or folder failed")
	}
	code(r.DeleteFolder(ctx, owner, folder.ID), "VALIDATION_FAILED")
	must(r.AddMember(ctx, owner, file.ID, editor.String()+"@history.integration.test", "editor"))
	must(r.AddMember(ctx, owner, file.ID, viewer.String()+"@history.integration.test", "viewer"))
	validator, err := domain.NewSceneValidator(5<<20, 10000, 32)
	must(err)
	v2 := json.RawMessage(`{"schemaVersion":3,"pages":[{"id":"page_main","name":"Updated","children":[]}],"nodes":{},"styles":{}}`)
	_, err = r.Save(ctx, SaveInput{OwnerID: owner, FileID: file.ID, MutationID: uuid.New(), BaseVersion: 1, Scene: v2})
	must(err)
	must(r.NameVersion(ctx, editor, file.ID, 1, "开始"))
	history, err := r.Versions(ctx, viewer, file.ID)
	must(err)
	if len(history) != 2 {
		t.Fatal("missing snapshots")
	}
	_, err = r.Version(ctx, other, file.ID, 1)
	code(err, "NOT_FOUND")
	code(r.NameVersion(ctx, viewer, file.ID, 1, "denied"), "READ_ONLY")
	key := uuid.New()
	restored, err := r.RestoreVersion(ctx, editor, file.ID, 1, 2, key, validator)
	must(err)
	if restored.CurrentVersion != 3 {
		t.Fatal("restore did not create a version")
	}
	var got, want any
	json.Unmarshal(restored.Scene, &got)
	json.Unmarshal(file.Scene, &want)
	a, _ := json.Marshal(got)
	b, _ := json.Marshal(want)
	if string(a) != string(b) {
		t.Fatal("restore changed scene")
	}
	retry, err := r.RestoreVersion(ctx, editor, file.ID, 1, 2, key, validator)
	must(err)
	if retry.CurrentVersion != 3 {
		t.Fatal("restore replay duplicated")
	}
	_, err = r.RestoreVersion(ctx, editor, file.ID, 2, 2, uuid.New(), validator)
	code(err, "VERSION_CONFLICT")
	must(r.Thumbnail(ctx, editor, file.ID, 3, ""))
	code(r.Thumbnail(ctx, editor, file.ID, 2, ""), "VERSION_CONFLICT")
	must(r.Delete(ctx, owner, file.ID))
	_, err = r.File(ctx, viewer, file.ID)
	code(err, "NOT_FOUND")
	_, total, err = r.Files(ctx, owner, 1, 20, FileFilter{Trash: true})
	must(err)
	if total != 1 {
		t.Fatal("missing trash file")
	}
	code(r.RestoreFile(ctx, viewer, file.ID), "NOT_FOUND")
	must(r.RestoreFile(ctx, owner, file.ID))
	_, err = r.File(ctx, viewer, file.ID)
	must(err)
	must(r.MoveFile(ctx, owner, file.ID, nil))
	must(r.DeleteFolder(ctx, owner, folder.ID))
	// Retention must preserve named snapshots while bounding automatic history.
	for version := int64(3); version < 58; version++ {
		_, err = r.Save(ctx, SaveInput{OwnerID: owner, FileID: file.ID, MutationID: uuid.New(), BaseVersion: version, Scene: v2})
		must(err)
	}
	history, err = r.Versions(ctx, owner, file.ID)
	must(err)
	if len(history) != 51 {
		t.Fatalf("retention: got %d versions", len(history))
	}
	_, err = r.Version(ctx, owner, file.ID, 1)
	must(err)
	must(r.NameVersion(ctx, owner, file.ID, 1, ""))
	history, err = r.Versions(ctx, owner, file.ID)
	must(err)
	if len(history) != 50 {
		t.Fatal("removing an old version name did not prune automatic history")
	}
	// Pre-migration files may have a current version without a history row.
	must(db.DB.Where("file_id = ?", file.ID).Delete(&FileVersion{}).Error)
	_, err = r.RestoreVersion(ctx, owner, file.ID, 58, 58, uuid.New(), validator)
	must(err)
}

package model

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"reflect"
	"testing"
	"time"

	"example.com/design-workbench/server/internal/domain"
	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

func TestSnapshotCopyIsImmutableAndAtomicIntegration(t *testing.T) {
	r, users := depthDB(t)
	ctx := context.Background()
	must := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	file, err := r.CreateFile(ctx, users[0], uuid.New(), "snapshot copy")
	must(err)
	raw, err := os.ReadFile("../../../contracts/sample.v3.document.json")
	must(err)
	input := SaveInput{OwnerID: users[0], FileID: file.ID, MutationID: uuid.New(), BaseVersion: 1, Scene: raw}
	_, err = r.Save(ctx, input)
	must(err)
	var snapshot FileVersion
	must(r.DB.Where("file_id=? AND version=2", file.ID).First(&snapshot).Error)
	var want, got any
	must(json.Unmarshal(raw, &want))
	must(json.Unmarshal(snapshot.Scene, &got))
	if !reflect.DeepEqual(got, want) || snapshot.ActorID == nil || *snapshot.ActorID != users[0] {
		t.Fatal("snapshot did not copy exact saved scene/actor")
	}
	_, err = r.Rename(ctx, users[0], file.ID, "renamed later")
	must(err)
	must(r.NameVersion(ctx, users[0], file.ID, 2, "keep"))
	var named FileVersion
	must(r.DB.Where("file_id=? AND version=2", file.ID).First(&named).Error)
	if named.Name != snapshot.Name || string(named.Scene) != string(snapshot.Scene) || !named.CreatedAt.Equal(snapshot.CreatedAt) || named.Label != "keep" {
		t.Fatal("naming/renaming overwrote immutable snapshot")
	}
	// Force a real database failure in this disposable test schema only.
	constraint := "reject_snapshot_" + uuid.New().String()[:8]
	must(r.DB.Exec("ALTER TABLE file_versions ADD CONSTRAINT " + constraint + " CHECK (file_id <> '" + file.ID.String() + "' OR version <> 3)").Error)
	t.Cleanup(func() { r.DB.Exec("ALTER TABLE file_versions DROP CONSTRAINT IF EXISTS " + constraint) })
	v, err := domain.NewSceneValidator(5<<20, 10000, 32)
	must(err)
	var doc map[string]any
	json.Unmarshal(raw, &doc)
	var id string
	var x any
	for key, n := range doc["nodes"].(map[string]any) {
		id = key
		x = n.(map[string]any)["x"]
		break
	}
	op := OperationsInput{UserID: users[0], FileID: file.ID, MutationID: uuid.New(), BaseVersion: 2, Changes: []domain.SceneChange{{Path: []string{"nodes", id, "x"}, HadBefore: true, Before: x, HasAfter: true, After: x.(float64) + 1}}}
	if _, _, err = r.ApplyOperations(ctx, op, v); err == nil {
		t.Fatal("snapshot failure acknowledged as a saved edit")
	}
	current, err := r.File(ctx, users[0], file.ID)
	must(err)
	json.Unmarshal(current.Scene, &got)
	if current.CurrentVersion != 2 || !reflect.DeepEqual(want, got) {
		t.Fatal("snapshot failure left a partial file update")
	}
	var receipts int64
	must(r.DB.Model(&FileOperation{}).Where("file_id=?", file.ID).Count(&receipts).Error)
	if receipts != 0 {
		t.Fatal("failed transaction left a save receipt")
	}
	must(r.DB.Exec("ALTER TABLE file_versions DROP CONSTRAINT " + constraint).Error)
	_, committed, err := r.ApplyOperations(ctx, op, v)
	must(err)
	if committed != 3 {
		t.Fatal("same mutation could not retry after rollback")
	}
	var saved FileVersion
	must(r.DB.Where("file_id=? AND version=3", file.ID).First(&saved).Error)
	current, err = r.File(ctx, users[0], file.ID)
	must(err)
	if string(current.Scene) != string(saved.Scene) {
		t.Fatal("acknowledged edit lacks exact durable snapshot")
	}
	rollback := errors.New("rollback test")
	err = r.DB.Transaction(func(tx *gorm.DB) error {
		locked, e := accessibleFile(tx, users[0], file.ID, true, true)
		if e != nil {
			return e
		}
		locked.CurrentVersion++
		if e = recordVersion(tx, locked, users[0]); e == nil {
			t.Fatal("snapshot accepted an unpersisted version")
		}
		return rollback
	})
	if !errors.Is(err, rollback) {
		t.Fatal(err)
	}
}

// Optional, private real-scene benchmark in the same disposable schema as tests.
func TestLargeSnapshotCopyProfileIntegration(t *testing.T) {
	path := os.Getenv("DESIGN_BENCH_SCENE")
	if path == "" {
		t.Skip("set DESIGN_BENCH_SCENE for real-scene snapshot profiling")
	}
	r, users := depthDB(t)
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	file, err := r.CreateFile(context.Background(), users[0], uuid.New(), "snapshot profile")
	if err != nil {
		t.Fatal(err)
	}
	file.Scene = raw
	file.CurrentVersion = 2
	if err = r.DB.Model(&file).Updates(map[string]any{"scene": file.Scene, "current_version": 2}).Error; err != nil {
		t.Fatal(err)
	}
	for _, mode := range []string{"client_jsonb_insert", "server_jsonb_copy"} {
		var total time.Duration
		for range 5 {
			err = r.DB.Transaction(func(tx *gorm.DB) error {
				if e := tx.Where("file_id=? AND version=2", file.ID).Delete(&FileVersion{}).Error; e != nil {
					return e
				}
				start := time.Now()
				var e error
				if mode == "server_jsonb_copy" {
					e = recordVersion(tx, file, users[0])
				} else {
					e = syncDevelopment(tx, file, users[0])
					if e == nil {
						e = tx.Clauses(clause.OnConflict{DoNothing: true}).Create(&FileVersion{FileID: file.ID, Version: 2, Name: file.Name, Scene: file.Scene, ActorID: &users[0], CreatedAt: time.Now().UTC()}).Error
					}
					if e == nil {
						e = tx.Exec("DELETE FROM file_versions WHERE file_id = ? AND label = '' AND version NOT IN (SELECT version FROM file_versions WHERE file_id = ? AND label = '' ORDER BY version DESC LIMIT 50)", file.ID, file.ID).Error
					}
				}
				total += time.Since(start)
				return e
			})
			if err != nil {
				t.Fatal(err)
			}
		}
		t.Logf("%s scene_bytes=%d iterations=5 mean_ms=%.2f", mode, len(raw), float64(total.Microseconds())/5000)
	}
}

package model

import (
	"context"
	"encoding/json"
	"os"
	"reflect"
	"strings"
	"sync"
	"testing"

	"example.com/design-workbench/server/internal/domain"
	"github.com/google/uuid"
)

func TestIncrementalSyncIntegration(t *testing.T) {
	r, users := depthDB(t)
	ctx := context.Background()
	must := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	file, err := r.CreateFile(ctx, users[0], uuid.New(), "incremental sync")
	must(err)
	raw, err := os.ReadFile("../../../contracts/sample.v2.document.json")
	must(err)
	var doc map[string]any
	must(json.Unmarshal(raw, &doc))
	doc["nodes"].(map[string]any)["text_component"].(map[string]any)["text"].(map[string]any)["content"] = strings.Repeat("x", 10000)
	raw, err = json.Marshal(doc)
	must(err)
	_, err = r.Save(ctx, SaveInput{OwnerID: users[0], FileID: file.ID, MutationID: uuid.New(), BaseVersion: 1, Scene: raw})
	must(err)
	must(r.AddMember(ctx, users[0], file.ID, users[1].String()+"@depth.integration.test", "viewer"))
	node := doc["nodes"].(map[string]any)["path_curve"].(map[string]any)
	v, err := domain.NewSceneValidator(5<<20, 10000, 32)
	must(err)
	input := OperationsInput{UserID: users[0], FileID: file.ID, MutationID: uuid.New(), BaseVersion: 2, Changes: []domain.SceneChange{{Path: []string{"nodes", "path_curve", "x"}, HadBefore: true, Before: node["x"], HasAfter: true, After: float64(99)}}}
	written, committed, err := r.OperationsState(ctx, input, v, true)
	must(err)
	if !written.Delta || written.BaseVersion != 2 || committed != 3 || len(written.Changes) != 1 {
		t.Fatal("write did not return an exact small delta")
	}
	updated := written.File
	for _, prefer := range []bool{false, true} {
		replay, receipt, e := r.OperationsState(ctx, input, v, prefer)
		must(e)
		if receipt != 3 || replay.File.CurrentVersion != 3 || replay.Delta != prefer {
			t.Fatal("full/delta replay must not create a second commit")
		}
	}
	state, err := r.SyncState(ctx, users[1], file.ID, 2, true)
	must(err)
	if !state.Delta || state.BaseVersion != 2 || state.File.CurrentVersion != 3 || state.File.Role != "viewer" || len(state.Changes) != 1 {
		t.Fatal("incremental sync metadata incorrect")
	}
	other, err := r.CreateFile(ctx, users[0], uuid.New(), "independent snapshot pair")
	must(err)
	_, err = r.Save(ctx, SaveInput{OwnerID: users[0], FileID: other.ID, MutationID: uuid.New(), BaseVersion: 1, Scene: raw})
	must(err)
	must(r.AddMember(ctx, users[0], other.ID, users[1].String()+"@depth.integration.test", "viewer"))
	otherInput := input
	otherInput.FileID = other.ID
	otherInput.MutationID = uuid.New()
	otherInput.Changes = append([]domain.SceneChange{}, input.Changes...)
	otherInput.Changes[0].After = float64(77)
	_, _, err = r.ApplyOperations(ctx, otherInput, v)
	must(err)
	var concurrent sync.WaitGroup
	for i := 0; i < 20; i++ {
		concurrent.Go(func() {
			id, expected := file.ID, float64(99)
			if i%2 == 1 {
				id, expected = other.ID, 77
			}
			user, role := users[0], "owner"
			if i%3 == 0 {
				user, role = users[1], "viewer"
			}
			s, e := r.SyncState(ctx, user, id, 2, true)
			if e != nil || !s.Delta || s.File.Role != role || s.File.ID != id || s.File.CurrentVersion != 3 {
				t.Errorf("concurrent delta changed authorization/file metadata: %v", e)
				return
			}
			encoded, _ := json.Marshal(s.Changes)
			var changes []domain.SceneChange
			json.Unmarshal(encoded, &changes)
			rebuilt, e := domain.ApplyChanges(raw, changes)
			var value map[string]any
			if e != nil || json.Unmarshal(rebuilt, &value) != nil || value["nodes"].(map[string]any)["path_curve"].(map[string]any)["x"] != expected {
				t.Error("concurrent delta crossed file/version boundaries")
			}
		})
	}
	concurrent.Wait()
	encoded, _ := json.Marshal(state.Changes)
	var changes []domain.SceneChange
	must(json.Unmarshal(encoded, &changes))
	result, err := domain.ApplyChanges(raw, changes)
	must(err)
	var actual, want any
	must(json.Unmarshal(result, &actual))
	must(json.Unmarshal(updated.Scene, &want))
	if !reflect.DeepEqual(actual, want) {
		t.Fatal("delta and full document disagree")
	}
	for _, version := range []int64{0, 2} {
		full, e := r.SyncState(ctx, users[1], file.ID, version, false)
		must(e)
		if full.Delta || len(full.File.Scene) == 0 {
			t.Fatal("legacy full sync changed")
		}
	}
	unchanged, err := r.SyncState(ctx, users[1], file.ID, 3, true)
	must(err)
	if unchanged.Delta || len(unchanged.File.Scene) != 0 {
		t.Fatal("unchanged poll loaded the scene")
	}
	recovered, err := r.SyncState(ctx, users[1], file.ID, 99, true)
	must(err)
	if recovered.Delta || recovered.File.CurrentVersion != 3 || len(recovered.File.Scene) == 0 {
		t.Fatal("a client ahead of a restored server must receive its full current scene")
	}
	must(r.DB.Where("file_id=? AND version=?", file.ID, 2).Delete(&FileVersion{}).Error)
	fallback, err := r.SyncState(ctx, users[1], file.ID, 2, true)
	must(err)
	if fallback.Delta || len(fallback.File.Scene) == 0 {
		t.Fatal("missing history must use full scene")
	}
	replay, receipt, err := r.OperationsState(ctx, input, v, true)
	must(err)
	if replay.Delta || receipt != 3 || len(replay.File.Scene) == 0 {
		t.Fatal("missing history must return the full idempotent write result")
	}
	must(r.RemoveMember(ctx, users[0], file.ID, users[1]))
	if _, err = r.SyncState(ctx, users[1], file.ID, 2, true); err == nil {
		t.Fatal("revoked user received incremental data")
	}
}

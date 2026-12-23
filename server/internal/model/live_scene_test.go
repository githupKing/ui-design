package model

import (
	"context"
	"encoding/json"
	"os"
	"testing"

	"example.com/design-workbench/server/internal/domain"
	"github.com/google/uuid"
)

func TestLiveSceneGateCancellationAndIsolation(t *testing.T) {
	r := &Workbench{}
	id := uuid.New()
	release, err := r.live().enter(context.Background(), id)
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if _, err = r.live().enter(ctx, id); err == nil {
		t.Fatal("cancelled waiter entered")
	}
	other, err := r.live().enter(context.Background(), uuid.New())
	if err != nil {
		t.Fatal(err)
	}
	other()
	release()
	if len(r.live().gates) != 0 {
		t.Fatal("idle gates leaked")
	}
}

func TestLiveSceneTransitionsAndBounds(t *testing.T) {
	raw, _ := os.ReadFile("../../../contracts/sample.v3.document.json")
	v, _ := domain.NewSceneValidator(5<<20, 10000, 32)
	proof, err := v.PrepareScene(raw)
	if err != nil {
		t.Fatal(err)
	}
	r := &Workbench{}
	id := uuid.New()
	r.live().put(id, 1, proof, 1, nil)
	for version := int64(2); version <= 60; version++ {
		r.live().put(id, version, proof, version-1, []domain.SceneChange{{Path: []string{"nodes", "x", "x"}, HadBefore: true, Before: float64(version - 1), HasAfter: true, After: float64(version)}})
	}
	if _, ok := r.live().delta(id, 1, 60); ok {
		t.Fatal("retained unbounded history")
	}
	changes, ok := r.live().delta(id, 58, 60)
	if !ok || len(changes) != 1 || changes[0].Before != float64(58) || changes[0].After != float64(60) {
		t.Fatal("transition composition incorrect")
	}
	changes[0].After = "tampered"
	fresh, _ := r.live().delta(id, 58, 60)
	if fresh[0].After != float64(60) {
		t.Fatal("response modified cache")
	}
	if _, ok = r.live().delta(uuid.New(), 58, 60); ok {
		t.Fatal("crossed file scope")
	}
	r.live().put(id, 62, proof, 61, nil)
	if _, ok = r.live().delta(id, 60, 62); ok {
		t.Fatal("gapped history accepted")
	}
	for i := 0; i < 10000; i++ {
		r.live().put(uuid.New(), 1, proof, 1, nil)
	}
	if r.live().bytes > liveSceneBudget {
		t.Fatal("cache exceeds byte budget")
	}
}

func TestLiveSceneCrossProcessVersionAndRevocationIntegration(t *testing.T) {
	r, users := depthDB(t)
	ctx := context.Background()
	must := func(e error) {
		t.Helper()
		if e != nil {
			t.Fatal(e)
		}
	}
	file, e := r.CreateFile(ctx, users[0], uuid.New(), "live proof")
	must(e)
	raw, e := os.ReadFile("../../../contracts/sample.v3.document.json")
	must(e)
	_, e = r.Save(ctx, SaveInput{OwnerID: users[0], FileID: file.ID, MutationID: uuid.New(), BaseVersion: 1, Scene: raw})
	must(e)
	must(r.AddMember(ctx, users[0], file.ID, users[1].String()+"@depth.integration.test", "editor"))
	var doc map[string]any
	must(json.Unmarshal(raw, &doc))
	nodes := doc["nodes"].(map[string]any)
	id := ""
	for key := range nodes {
		id = key
		break
	}
	x := nodes[id].(map[string]any)["x"].(float64)
	v, e := domain.NewSceneValidator(5<<20, 10000, 32)
	must(e)
	input := func(user uuid.UUID, version int64, before, after float64) OperationsInput {
		return OperationsInput{UserID: user, FileID: file.ID, MutationID: uuid.New(), BaseVersion: version, Changes: []domain.SceneChange{{Path: []string{"nodes", id, "x"}, HadBefore: true, Before: before, HasAfter: true, After: after}}}
	}
	_, version, e := r.ApplyOperations(ctx, input(users[0], 2, x, x+1), v)
	must(e)
	second := &Workbench{DB: r.DB}
	_, version, e = second.ApplyOperations(ctx, input(users[1], version, x+1, x+2), v)
	must(e)
	result, version, e := r.ApplyOperations(ctx, input(users[0], version, x+2, x+3), v)
	must(e)
	must(json.Unmarshal(result.Scene, &doc))
	if doc["nodes"].(map[string]any)[id].(map[string]any)["x"] != x+3 {
		t.Fatal("stale cache overwrote another process")
	}
	must(r.RemoveMember(ctx, users[0], file.ID, users[1]))
	if _, _, e = r.ApplyOperations(ctx, input(users[1], version, x+3, x+4), v); e == nil {
		t.Fatal("cached proof bypassed revoked permission")
	}
	if _, e = r.SyncState(ctx, users[1], file.ID, version-1, true); e == nil {
		t.Fatal("cached delta bypassed revoked permission")
	}
}

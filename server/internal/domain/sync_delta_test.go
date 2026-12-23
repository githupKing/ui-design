package domain

import (
	"bytes"
	"encoding/json"
	"fmt"
	"reflect"
	"strings"
	"testing"
)

func TestSyncDeltaRoundTripAndFallback(t *testing.T) {
	before := map[string]any{"schemaVersion": 3, "pages": []any{map[string]any{"id": "p", "children": []any{"a", "removed"}}}, "nodes": map[string]any{"a": map[string]any{"id": "a", "name": "old"}, "removed": map[string]any{"id": "removed"}, "unchanged": map[string]any{"text": strings.Repeat("x", 20000)}}, "styles": map[string]any{}}
	raw, _ := json.Marshal(before)
	var after map[string]any
	json.Unmarshal(raw, &after)
	nodes := after["nodes"].(map[string]any)
	nodes["a"].(map[string]any)["name"] = "new"
	delete(nodes, "removed")
	nodes["added"] = map[string]any{"id": "added"}
	after["pages"].([]any)[0].(map[string]any)["children"] = []any{"a", "added"}
	next, _ := json.Marshal(after)
	changes, ok := SyncDelta(raw, next)
	if !ok || len(changes) != 4 {
		t.Fatalf("expected four atomic changes, got %d %t", len(changes), ok)
	}
	// Decode as a client would: RawMessage values become objects, never strings.
	encoded, _ := json.Marshal(changes)
	var decoded []SceneChange
	json.Unmarshal(encoded, &decoded)
	result, err := ApplyChanges(raw, decoded)
	if err != nil {
		t.Fatal(err)
	}
	var actual any
	json.Unmarshal(result, &actual)
	if !reflect.DeepEqual(actual, after) {
		t.Fatal("delta lost an added/deleted node or page hierarchy")
	}
	if c, ok := SyncDelta(next, next); !ok || len(c) != 0 {
		t.Fatal("equal snapshots must allow an empty delta")
	}
	for i := 0; i < 600; i++ {
		nodes[fmt.Sprintf("node_%d", i)] = map[string]any{"name": "new"}
	}
	next, _ = json.Marshal(after)
	if _, ok := SyncDelta(raw, next); ok {
		t.Fatal("oversized change count must fall back")
	}
	if _, ok := SyncDelta([]byte(`{}`), []byte(`{}`)); ok {
		t.Fatal("invalid snapshots must fall back")
	}
	if _, ok := SyncDelta([]byte(`{"nodes":{}}`), []byte(`{"nodes":{"a":{"name":"new"}}}`)); ok {
		t.Fatal("delta larger than full snapshot must fall back")
	}
}

func TestSyncDeltaOwnsOnlyChangedFragments(t *testing.T) {
	before := []byte(`{"nodes":{"changed":{"x":1},"unchanged":{"text":"` + strings.Repeat("x", 20000) + `"}}}`)
	after := bytes.Replace(before, []byte(`"x":1`), []byte(`"x":2`), 1)
	changes, ok := SyncDelta(before, after)
	if !ok || len(changes) != 1 {
		t.Fatal("expected one small delta")
	}
	encoded, err := json.Marshal(changes)
	if err != nil {
		t.Fatal(err)
	}
	// A returned delta must neither alias nor retain either full source buffer.
	for i := range before {
		before[i] = ' '
	}
	for i := range after {
		after[i] = ' '
	}
	actual, err := json.Marshal(changes)
	if err != nil || !bytes.Equal(actual, encoded) {
		t.Fatal("delta retained mutable input storage")
	}
	for _, value := range []any{changes[0].Before, changes[0].After} {
		raw := value.(json.RawMessage)
		if cap(raw) > 64 {
			t.Fatal("small delta retains a full document buffer")
		}
	}
}

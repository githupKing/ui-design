package domain

import (
	"encoding/json"
	"testing"
)

func TestOperationsMergeAndReject(t *testing.T) {
	raw := []byte(`{"schemaVersion":2,"pages":[{"id":"page_main","name":"Page","children":["a","remote"]}],"nodes":{},"styles":{}}`)
	change := SceneChange{Path: []string{"pages", "page_main", "children"}, HadBefore: true, Before: []any{"a"}, HasAfter: true, After: []any{"a", "local"}}
	merged, err := ApplyChanges(raw, []SceneChange{change})
	if err != nil {
		t.Fatal(err)
	}
	var doc map[string]any
	json.Unmarshal(merged, &doc)
	children := doc["pages"].([]any)[0].(map[string]any)["children"].([]any)
	if len(children) != 3 {
		t.Fatal("concurrent insertion was lost")
	}
	for _, bad := range []SceneChange{
		{Path: []string{"pages", "page_main", "name"}, HadBefore: true, Before: "stale", HasAfter: true, After: "update"},
		{Path: []string{"nodes", "__proto__", "polluted"}, HasAfter: true, After: true},
		{Path: []string{"nodes", "missing", "x"}, HasAfter: true, After: float64(5)},
	} {
		if _, err = ApplyChanges(raw, []SceneChange{bad}); err == nil {
			t.Fatal("invalid operation accepted")
		}
	}
}

func TestPrototypeConfigurationOperations(t *testing.T) {
	raw := []byte(`{"schemaVersion":3,"pages":[],"nodes":{"remote":{"x":420}},"styles":{}}`)
	start := map[string]any{"startFrameId": "frame_one"}
	steps := []SceneChange{
		{Path: []string{"prototype"}, HasAfter: true, After: start},
		{Path: []string{"prototype", "startFrameId"}, HadBefore: true, Before: "frame_one", HasAfter: true, After: "frame_two"},
		{Path: []string{"prototype"}, HadBefore: true, Before: map[string]any{"startFrameId": "frame_two"}},
	}
	for _, step := range steps {
		next, err := ApplyChanges(raw, []SceneChange{step})
		if err != nil {
			t.Fatal(err)
		}
		var doc map[string]any
		if err := json.Unmarshal(next, &doc); err != nil {
			t.Fatal(err)
		}
		if doc["nodes"].(map[string]any)["remote"].(map[string]any)["x"] != float64(420) {
			t.Fatal("unrelated remote update lost")
		}
		if len(step.Path) == 1 && !step.HasAfter {
			if _, exists := doc["prototype"]; exists {
				t.Fatal("prototype not removed")
			}
		}
		if len(step.Path) == 2 && doc["prototype"].(map[string]any)["startFrameId"] != "frame_two" {
			t.Fatal("start frame not changed")
		}
		raw = next
	}
	for _, path := range [][]string{{"__proto__", "polluted"}, {"constructor", "prototype", "polluted"}, {"prototype", "__proto__", "polluted"}, {"prototype", "constructor"}, {"prototype", "prototype"}, {"nodes", "prototype", "polluted"}} {
		if _, err := ApplyChanges(raw, []SceneChange{{Path: path, HasAfter: true, After: true}}); err == nil {
			t.Fatalf("unsafe path accepted: %v", path)
		}
	}
}

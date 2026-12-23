package domain

import (
	"encoding/json"
	"testing"
)

func TestDevelopmentFingerprint(t *testing.T) {
	var doc map[string]any
	json.Unmarshal([]byte(`{"nodes":{"frame":{"type":"frame","parentId":"page","name":"Screen","children":["text"],"developmentStatus":"ready"},"text":{"type":"text","parentId":"frame","children":[],"text":{"content":"Before"},"textStyleId":"body"}},"styles":{"body":{"value":{"fontSize":16}},"unused":{"value":"red"}}}`), &doc)
	hash := func() string {
		raw, _ := json.Marshal(doc)
		got, err := DevelopmentGraph(raw)
		if err != nil {
			t.Fatal(err)
		}
		return got["frame"].Fingerprint
	}
	original := hash()
	nodes := doc["nodes"].(map[string]any)
	frame := nodes["frame"].(map[string]any)
	frame["developmentDueDate"] = "2026-12-31"
	frame["developmentRevision"] = "different"
	frame["locked"] = true
	doc["styles"].(map[string]any)["unused"] = map[string]any{"value": "blue"}
	if hash() != original {
		t.Fatal("workflow or unused style changed fingerprint")
	}
	doc["styles"].(map[string]any)["body"] = map[string]any{"value": map[string]any{"fontSize": 20}}
	if hash() == original {
		t.Fatal("referenced style not tracked")
	}
	changed := hash()
	nodes["text"].(map[string]any)["text"] = map[string]any{"content": "After"}
	if hash() == changed {
		t.Fatal("descendant edit not tracked")
	}
	frame["developmentDueDate"] = "2026-02-30"
	raw, _ := json.Marshal(doc)
	if _, err := DevelopmentGraph(raw); err == nil {
		t.Fatal("invalid date accepted")
	}
}

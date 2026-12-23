package domain

import (
	"bytes"
	"encoding/json"
	"os"
	"testing"
)

func TestDevelopmentStatusValidationAndOperations(t *testing.T) {
	raw, err := os.ReadFile("../../../contracts/sample.v3.document.json")
	if err != nil {
		t.Fatal(err)
	}
	v, err := NewSceneValidator(5<<20, 10000, 32)
	if err != nil {
		t.Fatal(err)
	}
	var doc map[string]any
	if err = json.Unmarshal(raw, &doc); err != nil {
		t.Fatal(err)
	}
	nodes := doc["nodes"].(map[string]any)
	container, leaf := "", ""
	for id, item := range nodes {
		n := item.(map[string]any)
		if n["type"] == "frame" {
			container = id
		}
		if n["type"] == "text" {
			leaf = id
		}
	}
	if container == "" || leaf == "" {
		t.Fatal("missing fixture nodes")
	}
	for _, status := range []string{"ready", "in_progress", "done"} {
		out, e := ApplyChanges(raw, []SceneChange{{Path: []string{"nodes", container, "developmentStatus"}, HasAfter: true, After: status}})
		if e != nil {
			t.Fatal(e)
		}
		if e = v.ValidateStructure(out); e != nil {
			t.Fatal(e)
		}
		restored, e := ApplyChanges(out, []SceneChange{{Path: []string{"nodes", container, "developmentStatus"}, HadBefore: true, Before: status}})
		if e != nil {
			t.Fatal(e)
		}
		if e = v.ValidateStructure(restored); e != nil {
			t.Fatal(e)
		}
		if bytes.Contains(restored, []byte("developmentStatus")) {
			t.Fatal("cleared status remained")
		}
	}
	for _, change := range []SceneChange{{Path: []string{"nodes", container, "developmentStatus"}, HasAfter: true, After: "unknown"}, {Path: []string{"nodes", leaf, "developmentStatus"}, HasAfter: true, After: "ready"}} {
		out, e := ApplyChanges(raw, []SceneChange{change})
		if e != nil {
			t.Fatal(e)
		}
		if v.ValidateStructure(out) == nil {
			t.Fatal("invalid status accepted")
		}
	}
	source, e := os.ReadFile("../../../contracts/document.schema.json")
	if e != nil {
		t.Fatal(e)
	}
	if !bytes.Equal(source, sceneSchema) {
		t.Fatal("frontend/backend contracts differ")
	}
}

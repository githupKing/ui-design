package domain

import (
	"encoding/json"
	"os"
	"testing"
)

func TestGridStylesBindingsAndIncrementalValidation(t *testing.T) {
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
	frame, rect := "", ""
	for id, value := range doc["nodes"].(map[string]any) {
		n := value.(map[string]any)
		if n["type"] == "frame" {
			frame = id
		}
		if n["type"] == "rect" {
			rect = id
		}
	}
	grid := map[string]any{"id": "grid", "type": "columns", "visible": true, "color": "#3567F624", "size": 64, "count": 4, "gutter": 16, "margin": 24, "alignment": "stretch"}
	style := map[string]any{"name": "桌面 / 四列", "kind": "grid", "value": []any{grid}, "published": true}
	changes := []SceneChange{{Path: []string{"styles", "gridstyle"}, HasAfter: true, After: style}, {Path: []string{"nodes", frame, "gridStyleId"}, HasAfter: true, After: "gridstyle"}}
	// Exercise the HTTP-decoded numeric representation and both cached/full paths.
	encoded, _ := json.Marshal(changes)
	if err = json.Unmarshal(encoded, &changes); err != nil {
		t.Fatal(err)
	}
	saved, err := ApplyValidatedChanges(raw, changes, v)
	if err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 2; i++ {
		if err = v.ValidateStructure(saved); err != nil {
			t.Fatal(err)
		}
	}
	bads := []SceneChange{
		{Path: []string{"nodes", rect, "gridStyleId"}, HasAfter: true, After: "gridstyle"},
		{Path: []string{"nodes", frame, "gridStyleId"}, HadBefore: true, Before: "gridstyle", HasAfter: true, After: "missing"},
		{Path: []string{"styles", "gridstyle"}, HadBefore: true, Before: changes[0].After},
		{Path: []string{"styles", "gridstyle", "value"}, HadBefore: true, Before: changes[0].After.(map[string]any)["value"], HasAfter: true, After: []any{grid, grid}},
		{Path: []string{"styles", "gridstyle", "value"}, HadBefore: true, Before: changes[0].After.(map[string]any)["value"], HasAfter: true, After: []any{}},
	}
	for _, change := range bads {
		encoded, _ = json.Marshal([]SceneChange{change})
		var decoded []SceneChange
		_ = json.Unmarshal(encoded, &decoded)
		if _, err = ApplyValidatedChanges(saved, decoded, v); err == nil {
			t.Fatalf("accepted invalid %v", change.Path)
		}
	}
	var linked map[string]any
	_ = json.Unmarshal(saved, &linked)
	source := linked["styles"].(map[string]any)["gridstyle"].(map[string]any)
	delete(source, "published")
	source["library"] = map[string]any{"fileId": "884206bd-7817-44eb-a12c-842b57f1e863", "sourceId": "source", "version": 2}
	encoded, _ = json.Marshal(linked)
	if err = v.ValidateStructure(encoded); err != nil {
		t.Fatal(err)
	}
	source["library"].(map[string]any)["fileId"] = "invalid"
	encoded, _ = json.Marshal(linked)
	if err = v.ValidateStructure(encoded); err == nil {
		t.Fatal("accepted malformed source file")
	}
	linked["schemaVersion"] = 1
	encoded, _ = json.Marshal(linked)
	if err = v.ValidateStructure(encoded); err == nil {
		t.Fatal("accepted grid styles in legacy schema")
	}
}

package domain

import (
	"encoding/json"
	"os"
	"testing"
)

func TestLayoutAidsValidatedPatches(t *testing.T) {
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
	frame := ""
	other := ""
	for id, item := range doc["nodes"].(map[string]any) {
		n := item.(map[string]any)
		if n["type"] == "frame" && n["layout"].(map[string]any)["mode"] == "none" {
			frame = id
		}
		if n["type"] == "rect" {
			other = id
		}
	}
	if frame == "" || other == "" {
		t.Fatal("fixture requires a frame and rectangle")
	}
	page := doc["pages"].([]any)[0].(map[string]any)["id"].(string)
	guides := []any{map[string]any{"id": "g1", "axis": "x", "position": -10.5}}
	grid := map[string]any{"id": "grid1", "type": "columns", "visible": true, "color": "#3567F624", "size": 64, "count": 4, "gutter": 16, "margin": 24, "alignment": "stretch"}
	for _, path := range [][]string{{"pages", page, "guides"}, {"nodes", frame, "guides"}, {"nodes", frame, "layoutGrids"}} {
		var value any = guides
		if path[2] == "layoutGrids" {
			value = []any{grid}
		}
		encoded, _ := json.Marshal(value)
		if err := json.Unmarshal(encoded, &value); err != nil {
			t.Fatal(err)
		}
		saved, e := ApplyValidatedChanges(raw, []SceneChange{{Path: path, HasAfter: true, After: value}}, v)
		if e != nil {
			t.Fatalf("%v: %v", path, e)
		}
		for i := 0; i < 2; i++ {
			if e = v.ValidateStructure(saved); e != nil {
				t.Fatal(e)
			}
		}
		if _, e = ApplyValidatedChanges(saved, []SceneChange{{Path: path, HadBefore: true, Before: value}}, v); e != nil {
			t.Fatal(e)
		}
	}
	bads := []SceneChange{
		{Path: []string{"nodes", other, "guides"}, HasAfter: true, After: guides},
		{Path: []string{"pages", page, "guides"}, HasAfter: true, After: []any{guides[0], map[string]any{"id": "g1", "axis": "y", "position": 22}}},
		{Path: []string{"nodes", frame, "guides"}, HasAfter: true, After: []any{map[string]any{"id": "g1", "axis": "z", "position": 0}}},
		{Path: []string{"nodes", frame, "layoutGrids"}, HasAfter: true, After: []any{grid, grid}},
	}
	for _, change := range bads {
		if _, e := ApplyValidatedChanges(raw, []SceneChange{change}, v); e == nil {
			t.Fatalf("invalid accepted %v", change.Path)
		}
	}
	grid["count"] = 0
	if _, e := ApplyValidatedChanges(raw, []SceneChange{{Path: []string{"nodes", frame, "layoutGrids"}, HasAfter: true, After: []any{grid}}}, v); e != nil {
		t.Fatal(e)
	}
	grid["count"] = -1
	if _, e := ApplyValidatedChanges(raw, []SceneChange{{Path: []string{"nodes", frame, "layoutGrids"}, HasAfter: true, After: []any{grid}}}, v); e == nil {
		t.Fatal("accepted negative count")
	}
}

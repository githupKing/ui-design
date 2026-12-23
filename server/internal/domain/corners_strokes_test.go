package domain

import (
	"encoding/json"
	"os"
	"testing"
)

func TestCornerAndStrokeValidation(t *testing.T) {
	raw, err := os.ReadFile("../../../contracts/sample.corners-strokes.document.json")
	if err != nil {
		t.Fatal(err)
	}
	validator, err := NewSceneValidator(5<<20, 10000, 32)
	if err != nil {
		t.Fatal(err)
	}
	if err = validator.ValidateStructure(raw); err != nil {
		t.Fatal(err)
	}
	for name, change := range map[string]func(map[string]any){
		"negative corner": func(p map[string]any) { p["cornerRadii"] = []int{-1, 0, 0, 0} },
		"short corners":   func(p map[string]any) { p["cornerRadii"] = []int{1, 2, 3} },
		"zero dash":       func(p map[string]any) { p["strokes"].([]any)[0].(map[string]any)["dash"] = []int{0, 0} },
		"negative dash":   func(p map[string]any) { p["strokes"].([]any)[0].(map[string]any)["dash"] = []int{2, -1} },
		"invalid cap":     func(p map[string]any) { p["strokes"].([]any)[0].(map[string]any)["cap"] = "invalid" },
		"invalid join":    func(p map[string]any) { p["strokes"].([]any)[0].(map[string]any)["join"] = "invalid" },
		"invalid arrow":   func(p map[string]any) { p["strokes"].([]any)[0].(map[string]any)["endArrow"] = "invalid" },
		"invalid miter":   func(p map[string]any) { p["strokes"].([]any)[0].(map[string]any)["miterLimit"] = 0 },
	} {
		t.Run(name, func(t *testing.T) {
			var doc map[string]any
			if err = json.Unmarshal(raw, &doc); err != nil {
				t.Fatal(err)
			}
			p := doc["nodes"].(map[string]any)["dash_rect"].(map[string]any)["paint"].(map[string]any)
			change(p)
			bad, _ := json.Marshal(doc)
			if validator.ValidateStructure(bad) == nil {
				t.Fatal("invalid paint accepted")
			}
			delta := []SceneChange{{Path: []string{"nodes", "dash_rect", "paint"}, HadBefore: true, Before: map[string]any{}, HasAfter: true, After: p}}
			// Compare against the actual prior value, so validation is reached after conflict checks.
			var original map[string]any
			json.Unmarshal(raw, &original)
			delta[0].Before = original["nodes"].(map[string]any)["dash_rect"].(map[string]any)["paint"]
			if _, err = ApplyValidatedChanges(raw, delta, validator); err == nil {
				t.Fatal("invalid delta accepted")
			}
		})
	}
}

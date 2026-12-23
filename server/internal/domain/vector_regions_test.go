package domain

import (
	"encoding/json"
	"os"
	"testing"
)

func TestVectorRegionsRoundtripAndValidation(t *testing.T) {
	raw, err := os.ReadFile("../../../contracts/sample.vector-depth.document.json")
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
	var original map[string]any
	if err = json.Unmarshal(raw, &original); err != nil {
		t.Fatal(err)
	}
	for name, mutate := range map[string]func(map[string]any){
		"missing edge": func(p map[string]any) {
			r := p["regions"].([]any)[0].(map[string]any)
			r["loops"].([]any)[0].([]any)[0].(map[string]any)["edgeId"] = "missing"
		},
		"unclosed boundary": func(p map[string]any) {
			r := p["regions"].([]any)[0].(map[string]any)
			ref := r["loops"].([]any)[0].([]any)[0].(map[string]any)
			ref["reversed"] = !ref["reversed"].(bool)
		},
		"duplicate region": func(p map[string]any) { p["regions"] = append(p["regions"].([]any), p["regions"].([]any)[0]) },
		"partial edge identifiers": func(p map[string]any) {
			delete(p["contours"].([]any)[0].(map[string]any)["anchors"].([]any)[0].(map[string]any), "edgeId")
		},
		"malformed color": func(p map[string]any) {
			p["regions"].([]any)[0].(map[string]any)["fills"].([]any)[0].(map[string]any)["color"] = "red;url(x)"
		},
		"unordered gradient": func(p map[string]any) {
			p["regions"].([]any)[0].(map[string]any)["fills"] = []any{map[string]any{"type": "linear", "visible": true, "angle": 0, "center": []float64{.5, .5}, "radius": .5, "stops": []any{map[string]any{"offset": 1, "color": "#FF0000FF"}, map[string]any{"offset": 0, "color": "#0000FFFF"}}}}
		},
	} {
		t.Run(name, func(t *testing.T) {
			var doc map[string]any
			json.Unmarshal(raw, &doc)
			p := doc["nodes"].(map[string]any)["vector_regions"].(map[string]any)["path"].(map[string]any)
			mutate(p)
			bad, _ := json.Marshal(doc)
			if validator.ValidateStructure(bad) == nil {
				t.Fatal("invalid region accepted")
			}
		})
	}
	node := original["nodes"].(map[string]any)["vector_regions"].(map[string]any)
	region := node["path"].(map[string]any)["regions"].([]any)[0].(map[string]any)
	ref := region["loops"].([]any)[0].([]any)[0].(map[string]any)
	delta := []SceneChange{{Path: []string{"nodes", "vector_regions", "path", "regions", "0", "loops", "0", "0", "edgeId"}, HadBefore: true, Before: ref["edgeId"], HasAfter: true, After: "missing"}}
	if _, err = ApplyValidatedChanges(raw, delta, validator); err == nil {
		t.Fatal("delta bypassed region references")
	}
}

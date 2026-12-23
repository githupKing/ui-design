package domain

import (
	"encoding/json"
	"os"
	"testing"
)

func TestInteractionFixtureAndNestedBooleans(t *testing.T) {
	raw, err := os.ReadFile("../../../contracts/sample.interactions.document.json")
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
	for name, mutate := range map[string]func(map[string]any){
		"unknown conditional variable": func(d map[string]any) {
			d["nodes"].(map[string]any)["rect_gate"].(map[string]any)["interactions"].([]any)[0].(map[string]any)["condition"].(map[string]any)["variableId"] = "missing_variable"
		},
		"wrong comparison value type": func(d map[string]any) {
			d["nodes"].(map[string]any)["rect_gate"].(map[string]any)["interactions"].([]any)[0].(map[string]any)["condition"].(map[string]any)["value"] = "string"
		},
		"missing alternate frame": func(d map[string]any) {
			d["nodes"].(map[string]any)["rect_gate"].(map[string]any)["interactions"].([]any)[0].(map[string]any)["elseTargetId"] = "missing_frame"
		},
		"assignment exceeds binding range": func(d map[string]any) {
			nodes := d["nodes"].(map[string]any)
			nodes["frame_start"].(map[string]any)["variableBindings"] = map[string]any{"opacity": "counter"}
			nodes["rect_set"].(map[string]any)["interactions"].([]any)[0].(map[string]any)["assignment"].(map[string]any)["value"] = 2
		},
		"nested source invalid": func(d map[string]any) {
			for _, item := range d["nodes"].(map[string]any) {
				n := item.(map[string]any)
				if tree, ok := n["boolean"]; ok {
					nested := tree.(map[string]any)["operands"].([]any)[0].(map[string]any)["boolean"].(map[string]any)
					nested["operands"].([]any)[0].(map[string]any)["id"] = nested["operands"].([]any)[1].(map[string]any)["id"]
					return
				}
			}
		},
	} {
		t.Run(name, func(t *testing.T) {
			var doc map[string]any
			json.Unmarshal(raw, &doc)
			mutate(doc)
			bad, _ := json.Marshal(doc)
			if validator.ValidateStructure(bad) == nil {
				t.Fatal("invalid interaction scene accepted")
			}
		})
	}
}

package domain

import (
	"encoding/json"
	"os"
	"testing"
)

func TestComponentPropertiesAndNestedSwaps(t *testing.T) {
	raw, err := os.ReadFile("../../../contracts/sample.component-properties.document.json")
	if err != nil {
		t.Fatal(err)
	}
	v, err := NewSceneValidator(5<<20, 10000, 32)
	if err != nil {
		t.Fatal(err)
	}
	if err = v.ValidateStructure(raw); err != nil {
		t.Fatal(err)
	}
	cases := []func(map[string]any){
		func(doc map[string]any) {
			for _, n := range doc["nodes"].(map[string]any) {
				node := n.(map[string]any)
				if p, ok := node["componentProperties"].([]any); ok && len(p) > 0 {
					p[0].(map[string]any)["targetId"] = "missing_node"
					return
				}
			}
		},
		func(doc map[string]any) {
			for _, n := range doc["nodes"].(map[string]any) {
				node := n.(map[string]any)
				if p, ok := node["componentProperties"].([]any); ok && len(p) > 1 {
					p[1].(map[string]any)["name"] = p[0].(map[string]any)["name"]
					return
				}
			}
		},
		func(doc map[string]any) {
			for _, n := range doc["nodes"].(map[string]any) {
				node := n.(map[string]any)
				if ref, ok := node["instance"].(map[string]any); ok {
					if swaps, ok := ref["swaps"].(map[string]any); ok {
						for _, s := range swaps {
							swap := s.(map[string]any)
							swap["mapping"].(map[string]any)[swap["componentId"].(string)] = "missing_copy"
							return
						}
					}
				}
			}
		},
		func(doc map[string]any) {
			for _, n := range doc["nodes"].(map[string]any) {
				node := n.(map[string]any)
				if _, ok := node["componentProperties"]; ok {
					delete(node, "componentProperties")
					return
				}
			}
		},
	}
	for i, change := range cases {
		var doc map[string]any
		json.Unmarshal(raw, &doc)
		change(doc)
		bad, _ := json.Marshal(doc)
		if v.ValidateStructure(bad) == nil {
			t.Fatalf("invalid component graph %d accepted", i)
		}
	}
}

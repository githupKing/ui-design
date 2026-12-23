package domain

import (
	"encoding/json"
	"os"
	"testing"
)

func TestAppearanceAndNestedComponentsSharedFixture(t *testing.T) {
	raw, err := os.ReadFile("../../../contracts/fixtures/appearance-components.document.json")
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
	for name, mutate := range map[string]func(map[string]any){
		"invalid polygon count": func(nodes map[string]any) {
			nodes["rounded_star"].(map[string]any)["shape"].(map[string]any)["count"] = 2
		},
		"invalid blend": func(nodes map[string]any) { nodes["rounded_star"].(map[string]any)["blendMode"] = "unsafe" },
		"invalid gradient stop": func(nodes map[string]any) {
			nodes["rounded_star"].(map[string]any)["paint"].(map[string]any)["fills"].([]any)[0].(map[string]any)["stops"].([]any)[0].(map[string]any)["offset"] = -1
		},
		"expose non instance": func(nodes map[string]any) {
			nodes["button_main"].(map[string]any)["exposedInstances"] = []string{"button_label"}
		},
		"nested mapping outside consumer": func(nodes map[string]any) {
			for _, value := range nodes {
				n := value.(map[string]any)
				if n["name"] == "两层暴露属性实例" {
					ref := n["instance"].(map[string]any)
					for _, swap := range ref["swaps"].(map[string]any) {
						r := swap.(map[string]any)
						r["mapping"].(map[string]any)[r["componentId"].(string)] = "button_main"
					}
					return
				}
			}
		},
	} {
		t.Run(name, func(t *testing.T) {
			var d map[string]any
			if err := json.Unmarshal(raw, &d); err != nil {
				t.Fatal(err)
			}
			mutate(d["nodes"].(map[string]any))
			invalid, _ := json.Marshal(d)
			if v.ValidateStructure(invalid) == nil {
				t.Fatal("invalid document accepted")
			}
		})
	}
}

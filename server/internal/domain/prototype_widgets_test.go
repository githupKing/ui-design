package domain

import (
	"encoding/json"
	"os"
	"testing"
)

func TestPrototypeWidgetContract(t *testing.T) {
	raw, e := os.ReadFile("../../../contracts/sample.widgets.document.json")
	if e != nil {
		t.Fatal(e)
	}
	validator, e := NewSceneValidator(5<<20, 10000, 32)
	if e != nil {
		t.Fatal(e)
	}
	if e = validator.ValidateStructure(raw); e != nil {
		t.Fatal(e)
	}
	for name, mutate := range map[string]func(map[string]any){"wrong value type": func(w map[string]any) { w["value"] = map[string]any{"not": "literal"} }, "missing variable": func(w map[string]any) { w["variableId"] = "missing" }, "invalid bounds": func(w map[string]any) { w["min"] = 10; w["max"] = 1 }} {
		t.Run(name, func(t *testing.T) {
			var doc map[string]any
			json.Unmarshal(raw, &doc)
			for _, value := range doc["nodes"].(map[string]any) {
				node := value.(map[string]any)
				if node["name"] == "input" {
					mutate(node["prototypeWidget"].(map[string]any))
					break
				}
			}
			bad, _ := json.Marshal(doc)
			if validator.ValidateStructure(bad) == nil {
				t.Fatal("invalid widget accepted")
			}
		})
	}
}

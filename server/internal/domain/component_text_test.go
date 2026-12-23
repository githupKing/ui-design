package domain

import (
	"encoding/json"
	"os"
	"testing"
)

func TestComponentTextFieldOverrides(t *testing.T) {
	raw, err := os.ReadFile("../../../contracts/sample.v3.document.json")
	if err != nil {
		t.Fatal(err)
	}
	v, err := NewSceneValidator(5<<20, 10000, 32)
	if err != nil {
		t.Fatal(err)
	}
	var scene map[string]any
	if err = json.Unmarshal(raw, &scene); err != nil {
		t.Fatal(err)
	}
	nodes := scene["nodes"].(map[string]any)
	for _, value := range nodes {
		ref, ok := value.(map[string]any)["instance"].(map[string]any)
		if !ok {
			continue
		}
		for key := range ref["mapping"].(map[string]any) {
			if nodes[key].(map[string]any)["type"] != "text" {
				continue
			}
			for _, tc := range []struct {
				fields       []string
				whole, valid bool
			}{
				{[]string{"content", "runs"}, true, true},
				{[]string{"fontSize"}, true, true},
				{[]string{"fontSize"}, false, false},
				{[]string{"invalid"}, true, false},
				{[]string{"content", "content"}, true, false},
			} {
				ref["textFields"] = map[string][]string{key: tc.fields}
				ref["overrides"] = map[string][]string{}
				if tc.whole {
					ref["overrides"] = map[string][]string{key: {"text"}}
				}
				data, err := json.Marshal(scene)
				if err != nil {
					t.Fatal(err)
				}
				if err = v.ValidateStructure(data); (err == nil) != tc.valid {
					t.Fatalf("unexpected result for %+v: %v", tc, err)
				}
			}
			return
		}
	}
	t.Fatal("no instance containing text in fixture")
}

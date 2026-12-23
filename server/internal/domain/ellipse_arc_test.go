package domain

import (
	"encoding/json"
	"os"
	"testing"
)

func TestEllipseArcSharedFixture(t *testing.T) {
	raw, err := os.ReadFile("../../../contracts/fixtures/ellipse-arc.document.json")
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
	for _, tc := range []struct {
		name, field string
		value       any
	}{
		{"start overflow", "start", 361}, {"sweep overflow", "sweep", -361},
		{"invalid inner ratio", "innerRatio", 1.1}, {"invalid mode", "mode", "unknown"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			var d map[string]any
			if err := json.Unmarshal(raw, &d); err != nil {
				t.Fatal(err)
			}
			n := d["nodes"].(map[string]any)["pie"].(map[string]any)
			n["ellipseArc"].(map[string]any)[tc.field] = tc.value
			invalid, _ := json.Marshal(d)
			if v.ValidateStructure(invalid) == nil {
				t.Fatal("invalid arc accepted")
			}
		})
	}
	var d map[string]any
	if err := json.Unmarshal(raw, &d); err != nil {
		t.Fatal(err)
	}
	d["nodes"].(map[string]any)["pie"].(map[string]any)["type"] = "rect"
	invalid, _ := json.Marshal(d)
	if v.ValidateStructure(invalid) == nil {
		t.Fatal("arc on rectangle accepted")
	}
}

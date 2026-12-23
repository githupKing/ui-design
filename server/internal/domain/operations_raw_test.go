package domain

import (
	"bytes"
	"encoding/json"
	"os"
	"reflect"
	"testing"
)

func TestRawNodePatchesMatchFullDocumentPatches(t *testing.T) {
	raw, err := os.ReadFile("../../../contracts/sample.v2.document.json")
	if err != nil {
		t.Fatal(err)
	}
	var doc map[string]any
	json.Unmarshal(raw, &doc)
	doc["schemaVersion"] = 3
	raw, _ = json.Marshal(doc)
	nodes := doc["nodes"].(map[string]any)
	path := nodes["path_curve"].(map[string]any)
	v, err := NewSceneValidator(5<<20, 10000, 32)
	if err != nil {
		t.Fatal(err)
	}
	// Exercise both sides of the optimization threshold against the same oracle.
	large := append(append([]byte{}, raw...), bytes.Repeat([]byte(" "), 8192)...)
	cases := [][]SceneChange{
		{{Path: []string{"nodes", "path_curve", "x"}, HadBefore: true, Before: path["x"], HasAfter: true, After: float64(49)}},
		{{Path: []string{"nodes", "path_curve", "x"}, HadBefore: true, Before: float64(-999), HasAfter: true, After: float64(49)}},
		{{Path: []string{"nodes", "path_curve", "x"}, HadBefore: true, Before: float64(-999), HasAfter: true, After: path["x"]}},
		{{Path: []string{"nodes", "path_curve", "paint", "fill"}, HadBefore: true, Before: path["paint"].(map[string]any)["fill"], HasAfter: true, After: "#abcdef12"}},
		{{Path: []string{"nodes", "path_curve"}, HadBefore: true, Before: path}, {Path: []string{"nodes", "path_curve"}, HasAfter: true, After: path}},
		{{Path: []string{"nodes", "new_node"}, HasAfter: true, After: path}, {Path: []string{"nodes", "new_node"}, HadBefore: true, Before: path}},
		{{Path: []string{"nodes", "path_curve", "parentId"}, HadBefore: true, Before: path["parentId"], HasAfter: true, After: "missing_parent"}},
		{{Path: []string{"nodes", "path_curve", "x"}, HadBefore: true, Before: path["x"], HasAfter: true, After: "invalid"}},
		{{Path: []string{"nodes", "__proto__", "x"}, HasAfter: true, After: float64(1)}},
		{{Path: []string{"pages", "page_main", "name"}, HadBefore: true, Before: "stale", HasAfter: true, After: "new"}},
	}
	for i, changes := range cases {
		want, wantErr := ApplyChanges(raw, changes)
		if wantErr == nil {
			wantErr = v.ValidateStructure(want)
		}
		for _, input := range [][]byte{raw, large} {
			got, gotErr := ApplyValidatedChanges(input, changes, v)
			if (gotErr == nil) != (wantErr == nil) {
				t.Fatalf("case %d disagrees: %v / %v", i, gotErr, wantErr)
			}
			if gotErr == nil {
				var a, b any
				json.Unmarshal(got, &a)
				json.Unmarshal(want, &b)
				if !reflect.DeepEqual(a, b) {
					t.Fatalf("case %d lost unrelated nodes or applied a different edit", i)
				}
			}
		}
	}
}

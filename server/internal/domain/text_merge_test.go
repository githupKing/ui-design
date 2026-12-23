package domain

import (
	"encoding/json"
	"os"
	"reflect"
	"testing"
)

func TestTextMergeSharedCases(t *testing.T) {
	raw, err := os.ReadFile("../../../contracts/text-merge.cases.json")
	if err != nil {
		t.Fatal(err)
	}
	var cases []struct {
		Name                            string
		Before, Local, Remote, Expected map[string]any
		Conflict                        bool
	}
	if err = json.Unmarshal(raw, &cases); err != nil {
		t.Fatal(err)
	}
	for _, c := range cases {
		t.Run(c.Name, func(t *testing.T) {
			for _, pair := range [][2]map[string]any{{c.Local, c.Remote}, {c.Remote, c.Local}} {
				got, ok := mergeTextValue(c.Before, pair[0], pair[1])
				if ok == c.Conflict {
					t.Fatalf("conflict result: ok=%v", ok)
				}
				if ok && !reflect.DeepEqual(got, c.Expected) {
					t.Fatalf("got %#v, want %#v", got, c.Expected)
				}
				scene, _ := json.Marshal(map[string]any{"nodes": map[string]any{"text_node": map[string]any{"text": pair[1]}}})
				merged, err := ApplyChanges(scene, []SceneChange{{Path: []string{"nodes", "text_node", "text"}, HadBefore: true, Before: c.Before, HasAfter: true, After: pair[0]}})
				if (err != nil) != c.Conflict {
					t.Fatalf("operation conflict %v", err)
				}
				if err == nil {
					var out map[string]any
					json.Unmarshal(merged, &out)
					got := out["nodes"].(map[string]any)["text_node"].(map[string]any)["text"]
					if !reflect.DeepEqual(got, c.Expected) {
						t.Fatalf("operation lost content: %#v", got)
					}
				}
			}
		})
	}
}

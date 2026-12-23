package domain

import (
	"bytes"
	"encoding/json"
	"os"
	"testing"
)

func TestMirrorRoundTripAndCachedValidation(t *testing.T) {
	raw, err := os.ReadFile("../../../contracts/sample.v3.document.json")
	if err != nil {
		t.Fatal(err)
	}
	v, err := NewSceneValidator(5<<20, 10000, 32)
	if err != nil {
		t.Fatal(err)
	}
	var doc map[string]any
	if err = json.Unmarshal(raw, &doc); err != nil {
		t.Fatal(err)
	}
	id := ""
	for key := range doc["nodes"].(map[string]any) {
		id = key
		break
	}
	if id == "" {
		t.Fatal("fixture has no nodes")
	}
	for _, field := range []string{"flipX", "flipY"} {
		path := []string{"nodes", id, field}
		for _, value := range []bool{true, false} {
			mirrored, e := ApplyValidatedChanges(raw, []SceneChange{{Path: path, HasAfter: true, After: value}}, v)
			if e != nil {
				t.Fatal(e)
			}
			if e = v.ValidateStructure(mirrored); e != nil {
				t.Fatal(e)
			}
			for _, invalid := range []any{"true", 1, nil} {
				if _, e = ApplyValidatedChanges(mirrored, []SceneChange{{Path: path, HadBefore: true, Before: value, HasAfter: true, After: invalid}}, v); e == nil {
					t.Fatalf("accepted invalid mirror %#v", invalid)
				}
			}
			restored, e := ApplyValidatedChanges(mirrored, []SceneChange{{Path: path, HadBefore: true, Before: value}}, v)
			if e != nil {
				t.Fatal(e)
			}
			if bytes.Contains(restored, []byte(field)) {
				t.Fatal("mirror was not removed by inverse operation")
			}
		}
	}
}

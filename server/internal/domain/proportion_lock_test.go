package domain

import (
	"bytes"
	"encoding/json"
	"os"
	"testing"
)

func TestProportionLockRoundTripAndCachedValidation(t *testing.T) {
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
	path := []string{"nodes", id, "constrainProportions"}
	for _, value := range []bool{true, false} {
		locked, e := ApplyValidatedChanges(raw, []SceneChange{{Path: path, HasAfter: true, After: value}}, v)
		if e != nil {
			t.Fatal(e)
		}
		if e = v.ValidateStructure(locked); e != nil {
			t.Fatal(e)
		}
		for _, invalid := range []any{"true", 1, nil} {
			if _, e = ApplyValidatedChanges(locked, []SceneChange{{Path: path, HadBefore: true, Before: value, HasAfter: true, After: invalid}}, v); e == nil {
				t.Fatalf("accepted invalid lock %#v", invalid)
			}
		}
		restored, e := ApplyValidatedChanges(locked, []SceneChange{{Path: path, HadBefore: true, Before: value}}, v)
		if e != nil {
			t.Fatal(e)
		}
		if bytes.Contains(restored, []byte("constrainProportions")) {
			t.Fatal("lock was not removed by inverse operation")
		}
	}
}

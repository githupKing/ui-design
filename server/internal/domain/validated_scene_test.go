package domain

import (
	"bytes"
	"encoding/json"
	"os"
	"reflect"
	"testing"
)

func TestPreparedSceneUsesCompactPersistedSize(t *testing.T) {
	raw, err := os.ReadFile("../../../contracts/sample.v3.document.json")
	if err != nil {
		t.Fatal(err)
	}
	var compact bytes.Buffer
	if err = json.Compact(&compact, raw); err != nil {
		t.Fatal(err)
	}
	v, err := NewSceneValidator(compact.Len(), 10000, 32)
	if err != nil {
		t.Fatal(err)
	}
	proof, err := v.PrepareScene(raw)
	if err != nil || len(proof.Bytes()) != compact.Len() {
		t.Fatal("persisted whitespace incorrectly counted", err)
	}
	v, err = NewSceneValidator(compact.Len()-1, 10000, 32)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = v.PrepareScene(raw); err == nil {
		t.Fatal("actual scene limit was bypassed")
	}
}

func TestValidatedSceneScalarEquivalenceAndIsolation(t *testing.T) {
	raw, err := os.ReadFile("../../../contracts/sample.v3.document.json")
	if err != nil {
		t.Fatal(err)
	}
	v, err := NewSceneValidator(5<<20, 10000, 32)
	if err != nil {
		t.Fatal(err)
	}
	proof, err := v.PrepareScene(raw)
	if err != nil {
		t.Fatal(err)
	}
	var doc map[string]any
	_ = json.Unmarshal(raw, &doc)
	nodes := doc["nodes"].(map[string]any)
	id := ""
	for key, n := range nodes {
		if n.(map[string]any)["type"] == "rect" {
			id = key
			break
		}
	}
	if id == "" {
		t.Fatal("missing rectangle")
	}
	values := []struct {
		field string
		value any
	}{{"x", float64(31)}, {"y", float64(-80)}, {"width", float64(55)}, {"height", float64(33)}, {"rotation", float64(15)}, {"name", "检查 中文 😄"}, {"opacity", .5}, {"visible", false}, {"locked", true}}
	for i := 0; i < 100; i++ {
		item := values[i%len(values)]
		before := nodes[id].(map[string]any)[item.field]
		changes := []SceneChange{{Path: []string{"nodes", id, item.field}, HadBefore: true, Before: before, HasAfter: true, After: item.value}}
		expected, e := ApplyValidatedChanges(raw, changes, v)
		if e != nil {
			t.Fatal(e)
		}
		edit, e := proof.Apply(changes)
		if e != nil {
			t.Fatal(e)
		}
		if edit.Replacements == nil {
			t.Fatal("scalar edit missed validated path")
		}
		var got, want any
		_ = json.Unmarshal(edit.Scene.Bytes(), &got)
		_ = json.Unmarshal(expected, &want)
		if !reflect.DeepEqual(got, want) {
			t.Fatal("incremental validation diverged from full validation")
		}
		if e = v.ValidateStructure(edit.Scene.Bytes()); e != nil {
			t.Fatal(e)
		}
		owned := edit.Scene.Bytes()
		owned[0] = '!'
		edit.Replacements[id][0] = '!'
		if e = v.ValidateStructure(edit.Scene.Bytes()); e != nil {
			t.Fatal("mutable output changed the proof", e)
		}
		proof = edit.Scene
		raw = expected
		_ = json.Unmarshal(raw, &doc)
		nodes = doc["nodes"].(map[string]any)
	}
}

func TestValidatedSceneNeverSkipsStructuralOrRangeChecks(t *testing.T) {
	raw, _ := os.ReadFile("../../../contracts/sample.v3.document.json")
	v, _ := NewSceneValidator(5<<20, 10000, 32)
	proof, err := v.PrepareScene(raw)
	if err != nil {
		t.Fatal(err)
	}
	var doc map[string]any
	_ = json.Unmarshal(raw, &doc)
	nodes := doc["nodes"].(map[string]any)
	id := ""
	for key := range nodes {
		id = key
		break
	}
	node := nodes[id].(map[string]any)
	for _, item := range []struct {
		field string
		value any
	}{{"width", float64(-1)}, {"opacity", float64(2)}, {"x", "oops"}, {"visible", float64(1)}, {"parentId", "missing"}, {"children", []any{id}}} {
		_, err = proof.Apply([]SceneChange{{Path: []string{"nodes", id, item.field}, HadBefore: true, Before: node[item.field], HasAfter: true, After: item.value}})
		if err == nil {
			t.Fatalf("invalid %s accepted", item.field)
		}
	}
	_, err = proof.Apply([]SceneChange{{Path: []string{"pages"}, HadBefore: true, Before: doc["pages"], HasAfter: true, After: []any{}}})
	if err == nil {
		t.Fatal("invalid graph accepted")
	}
	corrupt := proof.Bytes()
	corrupt[0] = '!'
	if _, err = v.PrepareScene(corrupt); err == nil {
		t.Fatal("unvalidated scene admitted")
	}
	// Legacy schemas retain their entire, version-specific validation route.
	doc["schemaVersion"] = float64(2)
	legacy, _ := json.Marshal(doc)
	if old, e := v.PrepareScene(legacy); e == nil {
		edit, e := old.Apply([]SceneChange{{Path: []string{"nodes", id, "x"}, HadBefore: true, Before: node["x"], HasAfter: true, After: float64(1)}})
		if e != nil || edit.Replacements != nil {
			t.Fatal("legacy proof used v3 shortcut", e)
		}
	}
}

func BenchmarkProvenSceneMovement(b *testing.B) {
	raw := benchmarkScene(b)
	v, err := NewSceneValidator(5<<20, 10000, 32)
	if err != nil {
		b.Fatal(err)
	}
	proof, err := v.PrepareScene(raw)
	if err != nil {
		b.Fatal(err)
	}
	var doc struct {
		Nodes map[string]struct {
			X float64 `json:"x"`
		}
	}
	_ = json.Unmarshal(raw, &doc)
	id := ""
	x := 0.0
	for key, n := range doc.Nodes {
		id = key
		x = n.X
		break
	}
	b.SetBytes(int64(len(raw)))
	b.ResetTimer()
	for b.Loop() {
		next := x + .25
		edit, e := proof.Apply([]SceneChange{{Path: []string{"nodes", id, "x"}, HadBefore: true, Before: x, HasAfter: true, After: next}})
		if e != nil {
			b.Fatal(e)
		}
		proof = edit.Scene
		x = next
	}
}

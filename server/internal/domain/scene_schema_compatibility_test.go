package domain

import (
	"bytes"
	"encoding/json"
	"os"
	"sync"
	"testing"

	"github.com/santhosh-tekuri/jsonschema/v6"
	"github.com/xeipuuv/gojsonschema"
)

// Keep the previous validator in tests as a compatibility oracle for the
// unchanged draft-07 contract, including legacy documents and invalid fields.
func TestSceneSchemaValidatorCompatibility(t *testing.T) {
	previous, err := gojsonschema.NewSchema(gojsonschema.NewBytesLoader(sceneSchema))
	if err != nil {
		t.Fatal(err)
	}
	current, err := NewSceneValidator(5<<20, 10000, 32)
	if err != nil {
		t.Fatal(err)
	}
	checked := 0
	compare := func(doc any, label string) {
		t.Helper()
		raw, err := json.Marshal(doc)
		if err != nil {
			t.Fatal(err)
		}
		old, err := previous.Validate(gojsonschema.NewBytesLoader(raw))
		if err != nil {
			t.Fatal(err)
		}
		value, err := jsonschema.UnmarshalJSON(bytes.NewReader(raw))
		if err != nil {
			t.Fatal(err)
		}
		valid := current.schema.Validate(value) == nil
		if valid != old.Valid() {
			t.Fatalf("schema compatibility mismatch: %s (old=%t new=%t)", label, old.Valid(), valid)
		}
		for range 2 {
			cachedErr := current.nodeValidation.validate(raw)
			if cached := cachedErr == nil; cached != valid {
				t.Fatalf("cached/raw schema mismatch: %s (full=%t cached=%t): %v", label, valid, cached, cachedErr)
			}
		}
		checked++
	}
	for _, name := range []string{"sample.document.json", "sample.v2.document.json", "sample.v3.document.json", "sample.interactions.document.json", "sample.workflow.document.json"} {
		raw, err := os.ReadFile("../../../contracts/" + name)
		if err != nil {
			t.Fatal(err)
		}
		var doc map[string]any
		if err = json.Unmarshal(raw, &doc); err != nil {
			t.Fatal(err)
		}
		compare(doc, name)
		doc["unknownField"] = true
		compare(doc, name+"/additionalProperties")
		delete(doc, "unknownField")
		seen := map[string]bool{}
		for _, value := range doc["nodes"].(map[string]any) {
			node := value.(map[string]any)
			kind := node["type"].(string)
			if seen[kind] {
				continue
			}
			seen[kind] = true
			for _, key := range []string{"type", "id", "name", "x", "width", "children", "paint", "text", "path", "layout", "instance", "exportSettings", "developmentStatus"} {
				original, exists := node[key]
				for _, bad := range []any{nil, "invalid", map[string]any{}} {
					node[key] = bad
					compare(doc, name+"/"+kind+"/"+key)
				}
				delete(node, key)
				compare(doc, name+"/"+kind+"/missing-"+key)
				if exists {
					node[key] = original
				}
			}
		}
	}
	t.Logf("Compared %d schema cases with the previous validator", checked)
}

func TestSceneValidatorConcurrentUse(t *testing.T) {
	raw, err := os.ReadFile("../../../contracts/sample.v3.document.json")
	if err != nil {
		t.Fatal(err)
	}
	v, err := NewSceneValidator(5<<20, 10000, 32)
	if err != nil {
		t.Fatal(err)
	}
	var group sync.WaitGroup
	for range 8 {
		group.Go(func() {
			for range 8 {
				if err := v.ValidateStructure(raw); err != nil {
					t.Error(err)
				}
				if err := v.ValidateStructure([]byte(`{"schemaVersion":3,"nodes":{}}`)); err == nil {
					t.Error("invalid document accepted during concurrent validation")
				}
			}
		})
	}
	group.Wait()
}

func TestValidatedOperationsKeepGraphAndSchemaChecks(t *testing.T) {
	raw, err := os.ReadFile("../../../contracts/sample.v2.document.json")
	if err != nil {
		t.Fatal(err)
	}
	v, err := NewSceneValidator(5<<20, 10000, 32)
	if err != nil {
		t.Fatal(err)
	}
	var doc map[string]any
	json.Unmarshal(raw, &doc)
	node := doc["nodes"].(map[string]any)["path_curve"].(map[string]any)
	for _, test := range []struct {
		field string
		after any
		valid bool
	}{{"x", float64(123), true}, {"x", "123", false}, {"x", 1e20, false}, {"parentId", "missing_parent", false}, {"children", []any{"path_curve"}, false}} {
		changes := []SceneChange{{Path: []string{"nodes", "path_curve", test.field}, HadBefore: true, Before: node[test.field], HasAfter: true, After: test.after}}
		result, err := ApplyValidatedChanges(raw, changes, v)
		if (err == nil) != test.valid {
			t.Fatalf("validated operation %s: valid=%t err=%v", test.field, test.valid, err)
		}
		if err == nil {
			if err = v.ValidateStructure(result); err != nil {
				t.Fatal("decoded result differs from serialized validation", err)
			}
		}
	}
	small, _ := NewSceneValidator(100, 10000, 32)
	if _, err = ApplyValidatedChanges(raw, nil, small); err == nil {
		t.Fatal("validated operations bypassed byte limit")
	}
}

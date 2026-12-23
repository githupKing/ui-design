package domain

import (
	"encoding/json"
	"fmt"
	"os"
	"strings"
	"testing"
)

func TestCachedNodesStillRequireWholeGraphValidation(t *testing.T) {
	raw, err := os.ReadFile("../../../contracts/sample.v2.document.json")
	if err != nil {
		t.Fatal(err)
	}
	var base map[string]any
	json.Unmarshal(raw, &base)
	base["schemaVersion"] = 3
	base["styles"].(map[string]any)["color_check"] = map[string]any{"name": "Color", "kind": "color", "value": "#123456ff"}
	base["nodes"].(map[string]any)["path_curve"].(map[string]any)["colorStyleId"] = "color_check"
	raw, _ = json.Marshal(base)
	v, err := NewSceneValidator(5<<20, 10000, 32)
	if err != nil {
		t.Fatal(err)
	}
	if err = v.ValidateStructure(raw); err != nil {
		t.Fatal(err)
	}
	for _, field := range []string{"pages", "styles"} {
		var doc map[string]json.RawMessage
		json.Unmarshal(raw, &doc)
		if field == "pages" {
			doc[field] = json.RawMessage(`[{"id":"page_main","name":"Page","children":[]}]`)
		} else {
			doc[field] = json.RawMessage(`{}`)
		}
		changed, _ := json.Marshal(doc)
		if err = v.ValidateStructure(changed); err == nil {
			t.Fatalf("unchanged cached nodes hid invalid %s references", field)
		}
	}
}

func TestNodeValidationCacheBoundAndEviction(t *testing.T) {
	v, err := NewSceneValidator(5<<20, 10000, 32)
	if err != nil {
		t.Fatal(err)
	}
	// Distinct real schema-valid nodes exercise eviction without retaining data.
	node := `{"id":"n","type":"rect","name":"%s","parentId":"page","x":0,"y":0,"width":10,"height":10,"rotation":0,"opacity":1,"visible":true,"locked":false,"children":[],"paint":{"fill":"#000000ff","stroke":"#00000000","strokeWidth":0,"radius":0}}`
	for start := 0; start <= validatedNodeCapacity; start += 4096 {
		nodes := map[string]json.RawMessage{}
		for i := start; i < start+4096 && i <= validatedNodeCapacity; i++ {
			nodes[fmt.Sprintf("n%d", i)] = json.RawMessage(fmt.Sprintf(node, fmt.Sprint(i)))
		}
		raw, _ := json.Marshal(map[string]any{"schemaVersion": 3, "pages": []any{map[string]any{"id": "page", "name": "Page", "children": []any{}}}, "nodes": nodes, "styles": map[string]any{}})
		if err = v.nodeValidation.validate(raw); err != nil {
			t.Fatal(err)
		}
	}
	if len(v.nodeValidation.valid) != validatedNodeCapacity || len(v.nodeValidation.order) != validatedNodeCapacity {
		t.Fatal("validation cache did not bound retained hashes")
	}
	// An edited node must be validated even when its ID was successfully checked.
	raw := fmt.Sprintf(`{"schemaVersion":3,"pages":[{"id":"page","name":"Page","children":[]}],"nodes":{"n":%s},"styles":{}}`, fmt.Sprintf(node, "0"))
	raw = strings.Replace(raw, `"width":10`, `"width":-1`, 1)
	if err = v.nodeValidation.validate([]byte(raw)); err == nil {
		t.Fatal("edited invalid node reused prior validity")
	}
}

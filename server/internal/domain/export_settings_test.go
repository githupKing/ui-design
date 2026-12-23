package domain

import (
	"encoding/json"
	"testing"
)

func TestSlicesPersistThroughOperationsAndValidateReferences(t *testing.T) {
	v, e := NewSceneValidator(5<<20, 10000, 32)
	if e != nil {
		t.Fatal(e)
	}
	raw := []byte(`{"schemaVersion":3,"pages":[{"id":"page_main","name":"Main","children":[]}],"nodes":{},"styles":{},"slices":{"slice_icon":{"id":"slice_icon","name":"icon","pageId":"page_main","x":0,"y":0,"width":16,"height":16,"exportSettings":[{"scale":2,"suffix":"@2x","format":"PNG"}]}}}`)
	if e = v.ValidateStructure(raw); e != nil {
		t.Fatal(e)
	}
	var doc map[string]any
	json.Unmarshal(raw, &doc)
	for _, page := range []string{"missing", "slice_icon"} {
		doc["slices"].(map[string]any)["slice_icon"].(map[string]any)["pageId"] = page
		b, _ := json.Marshal(doc)
		if v.ValidateStructure(b) == nil {
			t.Fatal("invalid page accepted")
		}
	}
	out, e := ApplyChanges(raw, []SceneChange{{Path: []string{"slices", "slice_icon", "name"}, HadBefore: true, Before: "icon", HasAfter: true, After: "icon_like"}})
	if e != nil {
		t.Fatal(e)
	}
	if e = v.ValidateStructure(out); e != nil {
		t.Fatal(e)
	}
}

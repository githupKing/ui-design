package domain

import (
	"encoding/json"
	"os"
	"testing"
)

func TestV3SharedFixtureAndPrototypeReferences(t *testing.T) {
	raw, err := os.ReadFile("../../../contracts/sample.v3.document.json")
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
	var doc map[string]any
	json.Unmarshal(raw, &doc)
	doc["prototype"] = map[string]any{"startFrameId": "missing_frame"}
	bad, _ := json.Marshal(doc)
	if v.ValidateStructure(bad) == nil {
		t.Fatal("dangling prototype accepted")
	}
	delete(doc, "prototype")
	for _, rawNode := range doc["nodes"].(map[string]any) {
		n := rawNode.(map[string]any)
		n["interactions"] = []any{map[string]any{"trigger": "click", "delay": 1000, "action": "navigate", "targetId": "missing_frame", "transition": "fade", "duration": 250}}
		break
	}
	bad, _ = json.Marshal(doc)
	if v.ValidateStructure(bad) == nil {
		t.Fatal("dangling interaction accepted")
	}
}

func TestSceneStructure(t *testing.T) {
	raw, err := os.ReadFile("../../../contracts/sample.document.json")
	if err != nil {
		t.Fatal(err)
	}
	validator, err := NewSceneValidator(5242880, 10000, 32)
	if err != nil {
		t.Fatal(err)
	}
	if err = validator.ValidateStructure(raw); err != nil {
		t.Fatal(err)
	}
	var autoHeight map[string]any
	if err = json.Unmarshal(raw, &autoHeight); err != nil {
		t.Fatal(err)
	}
	autoHeight["nodes"].(map[string]any)["title_main"].(map[string]any)["textAutoHeight"] = true
	legacy, _ := json.Marshal(autoHeight)
	if err = validator.ValidateStructure(legacy); err != nil {
		t.Fatal(err)
	}
	autoHeight["schemaVersion"] = 3
	title := autoHeight["nodes"].(map[string]any)["title_main"].(map[string]any)
	title["textAutoName"], title["textAutoLineHeight"] = true, true
	title["textList"], title["textEllipsis"] = "ordered", true
	updated, _ := json.Marshal(autoHeight)
	if err = validator.ValidateStructure(updated); err != nil {
		t.Fatal(err)
	}
	prepared, err := validator.PrepareScene(updated)
	if err != nil {
		t.Fatal(err)
	}
	edited, err := prepared.Apply([]SceneChange{
		{Path: []string{"nodes", "title_main", "textList"}, HadBefore: true, Before: "ordered", HasAfter: true, After: "bullet"},
		{Path: []string{"nodes", "title_main", "textEllipsis"}, HadBefore: true, Before: true, HasAfter: true, After: false},
	})
	if err != nil {
		t.Fatal(err)
	}
	if err = validator.ValidateStructure(edited.Scene.Bytes()); err != nil {
		t.Fatal(err)
	}
	for _, mutate := range []func(map[string]any){
		func(doc map[string]any) { doc["schemaVersion"] = 999 },
		func(doc map[string]any) {
			doc["schemaVersion"] = 3
			doc["nodes"].(map[string]any)["frame_login"].(map[string]any)["textAutoName"] = true
		},
		func(doc map[string]any) {
			doc["schemaVersion"] = 3
			doc["nodes"].(map[string]any)["title_main"].(map[string]any)["textList"] = "invalid"
		},
		func(doc map[string]any) {
			doc["schemaVersion"] = 3
			doc["nodes"].(map[string]any)["title_main"].(map[string]any)["textAutoLineHeight"] = "auto"
		},
		func(doc map[string]any) {
			doc["nodes"].(map[string]any)["frame_login"].(map[string]any)["textAutoHeight"] = true
		},
		func(doc map[string]any) {
			doc["nodes"].(map[string]any)["title_main"].(map[string]any)["parentId"] = "page_main"
		},
		func(doc map[string]any) {
			doc["nodes"].(map[string]any)["frame_login"].(map[string]any)["children"] = []any{"frame_login"}
		},
	} {
		var doc map[string]any
		if err = json.Unmarshal(raw, &doc); err != nil {
			t.Fatal(err)
		}
		mutate(doc)
		invalid, _ := json.Marshal(doc)
		if validator.ValidateStructure(invalid) == nil {
			t.Fatal("invalid scene accepted")
		}
	}
}

func TestSceneV3AppearanceAndTextRanges(t *testing.T) {
	raw, err := os.ReadFile("../../../contracts/sample.document.json")
	if err != nil {
		t.Fatal(err)
	}
	var scene map[string]any
	if err = json.Unmarshal(raw, &scene); err != nil {
		t.Fatal(err)
	}
	scene["schemaVersion"] = 3
	nodes := scene["nodes"].(map[string]any)
	text := nodes["title_main"].(map[string]any)["text"].(map[string]any)
	text["content"] = "A😀BC"
	text["runs"] = []any{map[string]any{"start": 3, "end": 5, "style": map[string]any{"fontSize": 40, "italic": true}}}
	paint := nodes["frame_login"].(map[string]any)["paint"].(map[string]any)
	paint["fills"] = []any{map[string]any{"type": "linear", "angle": 0, "center": []float64{.5, .5}, "radius": .5, "visible": true, "stops": []any{map[string]any{"offset": 0, "color": "#FF0000FF"}, map[string]any{"offset": 1, "color": "#0000FFFF"}}}}
	validator, err := NewSceneValidator(5242880, 10000, 32)
	if err != nil {
		t.Fatal(err)
	}
	check := func(want bool) {
		t.Helper()
		raw, _ := json.Marshal(scene)
		if (validator.ValidateStructure(raw) == nil) != want {
			t.Fatalf("unexpected v3 validation, valid=%v", want)
		}
	}
	check(true)
	scene["schemaVersion"] = 2
	check(false)
	scene["schemaVersion"] = 3
	text["runs"].([]any)[0].(map[string]any)["start"] = 2
	check(false)
	text["runs"].([]any)[0].(map[string]any)["start"] = 3
	paint["fills"].([]any)[0].(map[string]any)["stops"].([]any)[1].(map[string]any)["offset"] = -1
	check(false)
}

func TestComponentInfoOnlyOnMain(t *testing.T) {
	raw, err := os.ReadFile("../../../contracts/sample.document.json")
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
	doc["schemaVersion"] = 3
	frame := doc["nodes"].(map[string]any)["frame_login"].(map[string]any)
	frame["componentInfo"] = map[string]string{"description": "关注状态", "url": "https://example.test/docs"}
	check := func(want bool) {
		t.Helper()
		data, err := json.Marshal(doc)
		if err != nil {
			t.Fatal(err)
		}
		if (v.ValidateStructure(data) == nil) != want {
			t.Fatalf("component metadata validity should be %v", want)
		}
	}
	check(false)
	frame["component"] = true
	check(true)
	frame["componentInfo"] = map[string]string{"url": "data:text/html,stub"}
	check(false)
}

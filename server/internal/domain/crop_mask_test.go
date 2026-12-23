package domain

import (
	"encoding/json"
	"os"
	"testing"
)

func TestCropMaskPersistenceAndValidation(t *testing.T) {
	raw, err := os.ReadFile("../../../contracts/fixtures/crop-mask.document.json")
	if err != nil {
		t.Fatal(err)
	}
	validator, err := NewSceneValidator(5<<20, 10000, 32)
	if err != nil {
		t.Fatal(err)
	}
	if err = validator.ValidateStructure(raw); err != nil {
		t.Fatal(err)
	}
	out, err := ApplyChanges(raw, []SceneChange{{Path: []string{"nodes", "cropped_image", "imageCrop", "x"}, HadBefore: true, Before: 0.5, HasAfter: true, After: 0.3}})
	if err != nil {
		t.Fatal(err)
	}
	if err = validator.ValidateStructure(out); err != nil {
		t.Fatal(err)
	}
	for _, mutate := range []func(map[string]any){
		func(n map[string]any) { n["cropped_image"].(map[string]any)["imageCrop"].(map[string]any)["x"] = 0.9 },
		func(n map[string]any) {
			n["cropped_image"].(map[string]any)["imageCrop"].(map[string]any)["width"] = 0.0
		},
		func(n map[string]any) {
			n["circle_source"].(map[string]any)["imageCrop"] = map[string]any{"x": 0, "y": 0, "width": 1, "height": 1}
		},
		func(n map[string]any) {
			n["vector_mask"].(map[string]any)["mask"].(map[string]any)["sourceId"] = "cropped_image"
		},
		func(n map[string]any) { n["alpha_mask"].(map[string]any)["mask"].(map[string]any)["type"] = "vector" },
		func(n map[string]any) {
			n["background"].(map[string]any)["mask"] = map[string]any{"type": "alpha", "sourceId": "background"}
		},
	} {
		var doc map[string]any
		if err = json.Unmarshal(raw, &doc); err != nil {
			t.Fatal(err)
		}
		mutate(doc["nodes"].(map[string]any))
		data, _ := json.Marshal(doc)
		if validator.ValidateStructure(data) == nil {
			t.Fatal("invalid crop or mask accepted")
		}
	}
}

func TestImageFillOnShape(t *testing.T) {
	raw, err := os.ReadFile("../../../contracts/fixtures/crop-mask.document.json")
	if err != nil {
		t.Fatal(err)
	}
	v, err := NewSceneValidator(5<<20, 10000, 32)
	if err != nil {
		t.Fatal(err)
	}
	var doc map[string]any
	if err := json.Unmarshal(raw, &doc); err != nil {
		t.Fatal(err)
	}
	nodes := doc["nodes"].(map[string]any)
	shape := nodes["circle_source"].(map[string]any)
	shape["assetId"] = nodes["cropped_image"].(map[string]any)["assetId"]
	shape["imageTile"] = []int{96, 72}
	a := map[string]int{"brightness": -25, "contrast": 50, "saturation": 0}
	shape["imageAdjustments"] = a
	check := func(valid bool) {
		t.Helper()
		data, err := json.Marshal(doc)
		if err != nil {
			t.Fatal(err)
		}
		if err = v.ValidateStructure(data); (err == nil) != valid {
			t.Fatalf("wanted valid=%t, got %v", valid, err)
		}
	}
	for _, mode := range []string{"contain", "stretch", "tile", "cover"} {
		shape["imageFit"] = mode
		check(true)
	}
	shape["imageCrop"] = map[string]float64{"x": 0.1, "y": 0, "width": 0.9, "height": 1}
	check(true)
	a["contrast"] = 101
	check(false)
	a["contrast"] = 0
	delete(shape, "assetId")
	check(false)
}

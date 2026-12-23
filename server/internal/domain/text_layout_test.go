package domain

import (
	"encoding/json"
	"os"
	"testing"
)

func TestTextLayoutValidation(t *testing.T) {
	raw, err := os.ReadFile("../../../contracts/fixtures/appearance-components.document.json")
	if err != nil {
		t.Fatal(err)
	}
	var scene map[string]any
	if err := json.Unmarshal(raw, &scene); err != nil {
		t.Fatal(err)
	}
	v, err := NewSceneValidator(5<<20, 10000, 32)
	if err != nil {
		t.Fatal(err)
	}
	text := scene["nodes"].(map[string]any)["button_label"].(map[string]any)["text"].(map[string]any)
	values := map[string]string{"verticalAlign": "middle", "textCase": "title", "textWidth": "full", "ligatures": "none", "kerning": "normal"}
	for k, value := range values {
		text[k] = value
	}
	validate := func() error {
		data, err := json.Marshal(scene)
		if err != nil {
			t.Fatal(err)
		}
		return v.ValidateStructure(data)
	}
	if err := validate(); err != nil {
		t.Fatal(err)
	}
	for k, value := range values {
		text[k] = "invalid"
		if validate() == nil {
			t.Fatalf("unexpected %s value accepted", k)
		}
		text[k] = value
	}
}

package domain

import (
	"encoding/json"
	"os"
	"testing"
)

func TestPaintStyleReferences(t *testing.T) {
	v, err := NewSceneValidator(5<<20, 10000, 32)
	if err != nil {
		t.Fatal(err)
	}
	raw, err := os.ReadFile("../../../contracts/sample.v3.document.json")
	if err != nil {
		t.Fatal(err)
	}
	var scene sceneGraph
	if err = json.Unmarshal(raw, &scene); err != nil {
		t.Fatal(err)
	}
	frame := ""
	for id, n := range scene.Nodes {
		if n.Type == "frame" && scene.Nodes[n.ParentID].ID == "" {
			frame = id
			break
		}
	}
	if frame == "" {
		t.Fatal("missing visible frame")
	}
	var effects, strokes any
	if err = json.Unmarshal([]byte(`{"name":"阴影","kind":"effect","published":true,"value":[{"type":"shadow","visible":true,"x":1,"y":3,"blur":8,"color":"#00000044"}]}`), &effects); err != nil {
		t.Fatal(err)
	}
	if err = json.Unmarshal([]byte(`{"name":"描边","kind":"stroke","published":true,"value":[{"color":"#4080FFFF","visible":true,"width":2,"align":"inside","sides":[1,2,3,4]}]}`), &strokes); err != nil {
		t.Fatal(err)
	}
	changes := []SceneChange{
		{Path: []string{"styles", "shadow"}, HasAfter: true, After: effects},
		{Path: []string{"styles", "outline"}, HasAfter: true, After: strokes},
		{Path: []string{"nodes", frame, "effectStyleId"}, HasAfter: true, After: "shadow"},
		{Path: []string{"nodes", frame, "strokeStyleId"}, HasAfter: true, After: "outline"},
	}
	saved, err := ApplyValidatedChanges(raw, changes, v)
	if err != nil {
		t.Fatal(err)
	}
	if err = v.ValidateStructure(saved); err != nil {
		t.Fatal(err)
	}
	area, _, err := v.ReleaseArea(saved, frame)
	if err != nil {
		t.Fatal(err)
	}
	library, _, err := PublishedLibrary(saved)
	if err != nil {
		t.Fatal(err)
	}
	for _, data := range []json.RawMessage{area, library} {
		var view sceneGraph
		if err = json.Unmarshal(data, &view); err != nil || view.Styles["outline"].Kind != "stroke" || view.Styles["shadow"].Kind != "effect" {
			t.Fatal("missing style dependency", err)
		}
	}
	for _, bad := range []string{"outline", "unknown"} {
		_, err = ApplyValidatedChanges(saved, []SceneChange{{Path: []string{"nodes", frame, "effectStyleId"}, HadBefore: true, Before: "shadow", HasAfter: true, After: bad}}, v)
		if err == nil {
			t.Fatal("invalid effect binding accepted", bad)
		}
	}
}

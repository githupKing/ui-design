package domain

import (
	"encoding/json"
	"os"
	"strings"
	"testing"
)

func TestReleaseArea(t *testing.T) {
	v, err := NewSceneValidator(5<<20, 10000, 32)
	if err != nil {
		t.Fatal(err)
	}
	read := func(name string) []byte {
		b, err := os.ReadFile("../../../contracts/sample." + name + "document.json")
		if err != nil {
			t.Fatal(err)
		}
		return b
	}
	for _, name := range []string{"", "variables.", "component-properties.", "v3.", "workflow."} {
		b := read(name)
		var graph sceneGraph
		if err := json.Unmarshal(b, &graph); err != nil {
			t.Fatal(err)
		}
		var layers struct {
			Nodes map[string]struct {
				Visible bool `json:"visible"`
			} `json:"nodes"`
		}
		if e := json.Unmarshal(b, &layers); e != nil {
			t.Fatal(e)
		}
		for key, n := range graph.Nodes {
			if n.Type != "frame" && n.Type != "group" {
				continue
			}
			raw, title, err := v.ReleaseArea(b, key)
			hidden := false
			for id := key; graph.Nodes[id].ID != ""; id = graph.Nodes[id].ParentID {
				if !layers.Nodes[id].Visible {
					hidden = true
					break
				}
			}
			if hidden {
				if err == nil {
					t.Fatal("hidden root should not be published")
				}
				continue
			}
			if err != nil {
				t.Fatalf("%s %s %v", name, key, err)
			}
			var area sceneGraph
			if title == "" || json.Unmarshal(raw, &area) != nil || len(area.Pages) != 1 || len(area.Pages[0].Children) != 1 || area.Pages[0].Children[0] != key {
				t.Fatalf("wrong area %s", key)
			}
			var check func(id string)
			check = func(id string) {
				if area.Nodes[id].ID != id {
					t.Fatalf("missing %s", id)
				}
				for _, child := range graph.Nodes[id].Children {
					check(child)
				}
				delete(area.Nodes, id)
			}
			check(key)
			if len(area.Nodes) > 0 {
				t.Fatal("included unrelated layers")
			}
		}
	}
	var doc map[string]any
	json.Unmarshal(read("variables."), &doc)
	vars := doc["variables"].(map[string]any)
	vars["items"].(map[string]any)["private_unused"] = map[string]any{"name": "PRIVATE", "type": "string", "values": map[string]any{}}
	doc["styles"].(map[string]any)["private_style"] = map[string]any{"name": "PRIVATE"}
	raw, _ := json.Marshal(doc)
	area, _, err := v.ReleaseArea(raw, "frame")
	if err != nil || strings.Contains(string(area), "PRIVATE") {
		t.Fatal("unrelated tokens or styles", err)
	}
	for _, id := range []string{"nonexistent", "page", ""} {
		if _, _, err := v.ReleaseArea(raw, id); err == nil {
			t.Fatal("must not publish invalid root")
		}
	}
}

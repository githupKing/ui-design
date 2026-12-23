package domain

import (
	"encoding/json"
	"os"
	"testing"
)

func TestPublishedLibraryPrivacyAndDependencies(t *testing.T) {
	raw, e := os.ReadFile("../../../contracts/sample.component-properties.document.json")
	if e != nil {
		t.Fatal(e)
	}
	var source map[string]any
	json.Unmarshal(raw, &source)
	nodes := source["nodes"].(map[string]any)
	var main string
	for id, value := range nodes {
		if value.(map[string]any)["component"] == true {
			main = id
			break
		}
	}
	if main == "" {
		t.Fatal("missing fixture component")
	}
	node := nodes[main].(map[string]any)
	node["variableBindings"] = map[string]any{"opacity": "public_alias"}
	node["variableModes"] = map[string]any{"theme": "dark"}
	node["developmentAssignee"] = "private-user-identity"
	node["library"] = map[string]any{"fileId": "private-file-id", "sourceId": "private-component-id", "version": 1, "mapping": map[string]any{}}
	source["variables"] = map[string]any{"modes": []string{"default"}, "mode": "default", "collections": map[string]any{"theme": map[string]any{"name": "Theme", "modes": []string{"light", "dark"}, "mode": "light"}, "private": map[string]any{"name": "Private tokens", "modes": []string{"default"}, "mode": "default"}}, "items": map[string]any{"public_alias": map[string]any{"name": "Opacity", "type": "number", "values": map[string]any{"default": map[string]any{"alias": "base"}}}, "base": map[string]any{"name": "Base", "type": "number", "collectionId": "theme", "values": map[string]any{"light": .3, "dark": .7}}, "private_variable": map[string]any{"name": "Private variable", "type": "string", "collectionId": "private", "values": map[string]any{"default": "private content"}}}}
	for _, value := range nodes {
		n := value.(map[string]any)
		if n["type"] == "image" {
			n["assetId"] = "public-image"
		}
	}
	raw, _ = json.Marshal(source)
	result, _, e := PublishedLibrary(raw)
	if e != nil {
		t.Fatal(e)
	}
	var doc map[string]any
	json.Unmarshal(result, &doc)
	if doc["nodes"].(map[string]any)[main] == nil {
		t.Fatal("component omitted")
	}
	items := doc["variables"].(map[string]any)["items"].(map[string]any)
	if len(items) != 2 || items["public_alias"] == nil || items["base"] == nil {
		t.Fatal("dependency closure incorrect", items)
	}
	if doc["variables"].(map[string]any)["collections"].(map[string]any)["private"] != nil {
		t.Fatal("private collection leaked")
	}
	for _, value := range doc["nodes"].(map[string]any) {
		n := value.(map[string]any)
		if n["library"] != nil || n["developmentAssignee"] != nil {
			t.Fatal("private references leaked")
		}
	}
	validator, e := NewSceneValidator(5<<20, 10000, 32)
	if e != nil {
		t.Fatal(e)
	}
	if e = validator.ValidateStructure(result); e != nil {
		t.Fatal("published dependency snapshot invalid", e)
	}
}

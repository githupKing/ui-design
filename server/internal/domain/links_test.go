package domain

import (
	"encoding/json"
	"os"
	"testing"
)

func TestDocumentLinksAndScopedCopy(t *testing.T) {
	v, err := NewSceneValidator(5<<20, 10000, 32)
	if err != nil {
		t.Fatal(err)
	}
	raw, err := os.ReadFile("../../../contracts/sample.v3.document.json")
	if err != nil {
		t.Fatal(err)
	}
	var d map[string]any
	if err = json.Unmarshal(raw, &d); err != nil {
		t.Fatal(err)
	}
	nodes := d["nodes"].(map[string]any)
	ids := d["pages"].([]any)[0].(map[string]any)["children"].([]any)
	root, external := ids[0].(string), ids[1].(string)
	frame := nodes[root].(map[string]any)
	children := frame["children"].([]any)
	var textID string
	for _, id := range children {
		if nodes[id.(string)].(map[string]any)["type"] == "text" {
			textID = id.(string)
		}
	}
	if textID == "" {
		t.Fatal("missing text fixture")
	}
	style := nodes[textID].(map[string]any)["text"].(map[string]any)["runs"].([]any)[0].(map[string]any)["style"].(map[string]any)
	address := "https://example.test/docs?q=说明&lang=zh"
	style["href"] = address
	var wire map[string]any
	if err = json.Unmarshal([]byte(`{"id":"wire","type":"path","name":"说明","parentId":"p","x":5,"y":7,"width":200,"height":20,"rotation":0,"opacity":1,"visible":true,"locked":false,"children":[],"paint":{"fill":"#00000000","stroke":"#000000FF","strokeWidth":2,"radius":0},"path":{"fillRule":"nonzero","contours":[{"closed":false,"anchors":[{"x":0,"y":0,"inX":0,"inY":0,"outX":0,"outY":0},{"x":200,"y":20,"inX":0,"inY":0,"outX":0,"outY":0}]}]}}`), &wire); err != nil {
		t.Fatal(err)
	}
	wire["parentId"] = root
	wire["connector"] = map[string]any{"routing": "straight", "start": map[string]any{"side": "auto", "nodeId": textID}, "end": map[string]any{"nodeId": external, "side": "top"}}
	nodes["wire"] = wire
	frame["children"] = append(children, "wire")
	raw, err = json.Marshal(d)
	if err != nil {
		t.Fatal(err)
	}
	if err = v.ValidateStructure(raw); err != nil {
		t.Fatal(err)
	}
	for _, target := range []string{"missing", "wire", root, external} {
		if _, err = ApplyValidatedChanges(raw, []SceneChange{{Path: []string{"nodes", "wire", "connector", "start", "nodeId"}, HadBefore: true, Before: textID, HasAfter: true, After: target}}, v); err == nil {
			t.Fatalf("accepted invalid terminal %s", target)
		}
	}
	area, _, err := v.ReleaseArea(raw, root)
	if err != nil {
		t.Fatal(err)
	}
	var release sceneGraph
	if err = json.Unmarshal(area, &release); err != nil {
		t.Fatal(err)
	}
	c := release.Nodes["wire"].Connector
	if c == nil || c.End != nil || c.Start == nil || c.Start.NodeID != textID {
		t.Fatal("scoped wire should preserve only internal references")
	}
	for _, bad := range []string{"javascript:alert(1)", "//site", "https://u:p@example.org", "https:///test", "https://test.org/%xx", "https://example.org:96000/", "https://example.org/\nabc"} {
		style["href"] = bad
		data, _ := json.Marshal(d)
		if err = v.ValidateStructure(data); err == nil {
			t.Fatalf("accepted unsafe URL %q", bad)
		}
	}
}

func TestTypingAtLinkBoundaryDoesNotChangeDestination(t *testing.T) {
	state := mergeTextState{Content: []uint16{'a', 'b', 'c'}, Runs: []textSpan{{0, 2, map[string]any{"href": "https://example.test", "fontWeight": 700}}}}
	got := projectText(state, textEdit{Start: 2, End: 2, Insert: []uint16{'d'}})
	if len(got.Runs) != 2 || got.Runs[1].Style["href"] != nil || got.Runs[1].Style["fontWeight"] != 700 || got.Runs[0].Style["href"] == nil {
		t.Fatal(got.Runs)
	}
}

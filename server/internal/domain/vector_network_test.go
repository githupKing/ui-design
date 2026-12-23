package domain

import (
	"encoding/json"
	"os"
	"testing"
)

func TestP2AppearanceAndVectorNetworkValidation(t *testing.T) {
	raw, err := os.ReadFile("../../../contracts/sample.p2.document.json")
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
	var doc map[string]any
	if err = json.Unmarshal(raw, &doc); err != nil {
		t.Fatal(err)
	}
	nodes := doc["nodes"].(map[string]any)
	network := nodes["p2_network"].(map[string]any)
	contours := network["path"].(map[string]any)["contours"].([]any)
	joint := contours[1].(map[string]any)["anchors"].([]any)[0].(map[string]any)
	old := joint["x"]
	joint["x"] = 999.0
	bad, _ := json.Marshal(doc)
	if validator.ValidateStructure(bad) == nil {
		t.Fatal("divergent shared vertex accepted")
	}
	joint["x"] = old
	id := joint["vertexId"]
	delete(joint, "vertexId")
	bad, _ = json.Marshal(doc)
	if validator.ValidateStructure(bad) == nil {
		t.Fatal("partial network accepted")
	}
	joint["vertexId"] = id
	delta := []SceneChange{{Path: []string{"nodes", "p2_network", "path", "contours", "1", "anchors", "0", "x"}, HadBefore: true, Before: old, HasAfter: true, After: 999.0}}
	if _, err = ApplyValidatedChanges(raw, delta, validator); err == nil {
		t.Fatal("delta bypassed shared vertex validation")
	}
	border := nodes["p2_border"].(map[string]any)
	border["type"] = "ellipse"
	bad, _ = json.Marshal(doc)
	if validator.ValidateStructure(bad) == nil {
		t.Fatal("non-box side stroke accepted")
	}
	border["type"] = "rect"
	glass := nodes["p2_glass"].(map[string]any)
	glass["type"] = "group"
	bad, _ = json.Marshal(doc)
	if validator.ValidateStructure(bad) == nil {
		t.Fatal("unbounded group backdrop accepted")
	}
}

func TestTrimmedBooleanNetworkNeedsClosedPaintedFace(t *testing.T) {
	const data = `{"operands":[{"id":"network","path":{
   "contours":[
    {"closed":false,"anchors":[{"vertexId":"a","x":0,"y":0,"edgeId":"ab"},{"vertexId":"b","x":20,"y":0,"edgeId":"bc"},{"vertexId":"c","x":0,"y":20}]},
    {"closed":false,"anchors":[{"vertexId":"c","x":0,"y":20,"edgeId":"ca"},{"vertexId":"a","x":0,"y":0}]}
   ],
   "regions":[{"id":"triangle","loops":[[{"edgeId":"ab"},{"edgeId":"bc"},{"edgeId":"ca"}]],"fills":[{"visible":true}]}]
 }},{"id":"rect"}]}`
	var root booleanTree
	if err := json.Unmarshal([]byte(data), &root); err != nil {
		t.Fatal(err)
	}
	if !validBooleanTree(&root) {
		t.Fatal("the directed edges form a painted triangle")
	}
	r := &root.Operands[0].Path.Regions[0]
	r.Fills[0].Visible = false
	if validBooleanTree(&root) {
		t.Fatal("open strokes without a visible face cannot form a Boolean operand")
	}
	r.Fills[0].Visible = true
	r.Loops[0][1].Reversed = true
	if validBooleanTree(&root) {
		t.Fatal("a broken boundary must be rejected even with a visible fill")
	}
}

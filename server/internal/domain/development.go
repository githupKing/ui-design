package domain

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"strings"
	"time"
)

type DevelopmentNode struct{ ID, PageID, Name, Status, Assignee, DueDate, Revision, Fingerprint string }

// Merkle fingerprints include descendants and referenced styles, not workflow metadata.
// Computing each subtree once keeps nested containers linear in document size.
func DevelopmentGraph(raw json.RawMessage) (map[string]DevelopmentNode, error) {
	var doc struct {
		Nodes     map[string]map[string]any `json:"nodes"`
		Styles    map[string]map[string]any `json:"styles"`
		Variables struct {
			Mode  string         `json:"mode"`
			Items map[string]any `json:"items"`
		} `json:"variables"`
	}
	if err := json.Unmarshal(raw, &doc); err != nil {
		return nil, err
	}
	str := func(n map[string]any, key string) string { v, _ := n[key].(string); return v }
	cache := map[string]string{}
	active := map[string]bool{}
	var digest func(string, int) (string, error)
	digest = func(id string, depth int) (string, error) {
		if value, ok := cache[id]; ok {
			return value, nil
		}
		n, ok := doc.Nodes[id]
		if !ok || depth > 32 || active[id] {
			return "", Invalid("交付容器结构无效")
		}
		active[id] = true
		value := map[string]any{}
		for key, v := range n {
			if key != "children" && key != "id" && key != "locked" && !strings.HasPrefix(key, "development") {
				value[key] = v
			}
		}
		// Only referenced styles influence this subtree; unused style edits do not flag it.
		for _, key := range []string{"colorStyleId", "textStyleId", "effectStyleId", "strokeStyleId"} {
			if ref := str(n, key); ref != "" {
				value["resolved_"+key] = doc.Styles[ref]
			}
		}
		if bindings, ok := n["variableBindings"].(map[string]any); ok {
			resolved := map[string]any{}
			for field, ref := range bindings {
				if key, ok := ref.(string); ok {
					resolved[field] = doc.Variables.Items[key]
				}
			}
			value["resolved_variables"] = resolved
			value["variable_mode"] = doc.Variables.Mode
		}
		encoded, err := json.Marshal(value)
		if err != nil {
			return "", err
		}
		h := sha256.New()
		h.Write(encoded)
		children, _ := n["children"].([]any)
		for _, child := range children {
			key, _ := child.(string)
			v, e := digest(key, depth+1)
			if e != nil {
				return "", e
			}
			h.Write([]byte(v))
		}
		result := hex.EncodeToString(h.Sum(nil))
		cache[id] = result
		delete(active, id)
		return result, nil
	}
	result := map[string]DevelopmentNode{}
	for id, n := range doc.Nodes {
		item := DevelopmentNode{ID: id, Name: str(n, "name"), Status: str(n, "developmentStatus"), Assignee: str(n, "developmentAssignee"), DueDate: str(n, "developmentDueDate"), Revision: str(n, "developmentRevision")}
		if item.Status == "" && item.Assignee == "" && item.DueDate == "" {
			continue
		}
		if str(n, "type") != "frame" && str(n, "type") != "group" {
			return nil, Invalid("只有画板或容器可设置交付信息")
		}
		if item.DueDate != "" {
			if _, err := time.Parse("2006-01-02", item.DueDate); err != nil {
				return nil, Invalid("截止日期无效")
			}
		}
		parent := str(n, "parentId")
		for depth := 0; doc.Nodes[parent] != nil; depth++ {
			if depth >= 32 {
				return nil, Invalid("交付容器层级无效")
			}
			parent = str(doc.Nodes[parent], "parentId")
		}
		item.PageID = parent
		if item.Status == "ready" || item.Status == "done" {
			var err error
			item.Fingerprint, err = digest(id, 1)
			if err != nil {
				return nil, err
			}
		}
		result[id] = item
	}
	return result, nil
}

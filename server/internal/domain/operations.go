package domain

import (
	"encoding/json"
	"reflect"
)

type SceneChange struct {
	Path      []string `json:"path"`
	HadBefore bool     `json:"hadBefore"`
	Before    any      `json:"before"`
	HasAfter  bool     `json:"hasAfter"`
	After     any      `json:"after"`
}

func ApplyChanges(raw []byte, changes []SceneChange) ([]byte, error) {
	doc, err := applyChanges(raw, changes)
	if err != nil {
		return nil, err
	}
	return json.Marshal(doc)
}

// Decode only touched nodes for the common large-document patch. The resulting
// complete document still passes all schema, graph, reference and size checks.
func ApplyValidatedChanges(raw []byte, changes []SceneChange, validator *SceneValidator) ([]byte, error) {
	partial := len(raw) >= 8192
	for _, c := range changes {
		if len(c.Path) < 2 || c.Path[0] != "nodes" {
			partial = false
			break
		}
	}
	var scene []byte
	var err error
	var parts *sceneParts
	if partial {
		parts = &sceneParts{}
		scene, err = applyNodeChanges(raw, changes, parts)
	} else {
		scene, err = ApplyChanges(raw, changes)
	}
	if err != nil {
		return nil, err
	}
	if err = validator.validateStructure(scene, parts); err != nil {
		return nil, err
	}
	return scene, nil
}

func applyNodeChanges(raw []byte, changes []SceneChange, parts *sceneParts) ([]byte, error) {
	var root map[string]borrowedJSON
	if err := json.Unmarshal(raw, &root); err != nil || root == nil {
		return nil, invalidScene()
	}
	var nodes map[string]borrowedJSON
	if err := json.Unmarshal(root["nodes"], &nodes); err != nil || nodes == nil {
		return nil, invalidScene()
	}
	touched := make(map[string]bool)
	values := make(map[string]any)
	for _, c := range changes {
		id := c.Path[1]
		if touched[id] {
			continue
		}
		touched[id] = true
		if value, ok := nodes[id]; ok {
			var decoded any
			if err := json.Unmarshal(value, &decoded); err != nil {
				return nil, invalidScene()
			}
			values[id] = decoded
		}
	}
	if err := applyDecodedChanges(map[string]any{"nodes": values}, changes); err != nil {
		return nil, err
	}
	for id := range touched {
		if value, ok := values[id]; ok {
			encoded, err := json.Marshal(value)
			if err != nil {
				return nil, err
			}
			nodes[id] = encoded
		} else {
			delete(nodes, id)
		}
	}
	encoded, err := json.Marshal(nodes)
	if err != nil {
		return nil, err
	}
	root["nodes"] = encoded
	parts.fields, parts.nodes = root, nodes
	return json.Marshal(root)
}

func applyChanges(raw []byte, changes []SceneChange) (map[string]any, error) {
	var doc map[string]any
	if err := json.Unmarshal(raw, &doc); err != nil {
		return nil, invalidScene()
	}
	if err := applyDecodedChanges(doc, changes); err != nil {
		return nil, err
	}
	return doc, nil
}

func applyDecodedChanges(doc map[string]any, changes []SceneChange) error {
	if len(changes) > 20000 {
		return Invalid("一次修改超过 20000 个字段，请分批操作")
	}
	for _, c := range changes {
		if len(c.Path) < 1 || len(c.Path) > 12 {
			return Invalid("修改路径无效")
		}
		if c.Path[0] != "nodes" && c.Path[0] != "pages" && c.Path[0] != "styles" && c.Path[0] != "schemaVersion" && c.Path[0] != "variables" && c.Path[0] != "prototype" && c.Path[0] != "slices" {
			return Invalid("修改路径无效")
		}
		var current any = doc
		for i, key := range c.Path {
			// "prototype" at the root is the design's interaction configuration.
			if key == "__proto__" || key == "constructor" || (key == "prototype" && i != 0) {
				return Invalid("修改路径无效")
			}
		}
		for _, key := range c.Path[:len(c.Path)-1] {
			switch p := current.(type) {
			case map[string]any:
				current = p[key]
			case []any:
				current = nil
				for _, entry := range p {
					if item, ok := entry.(map[string]any); ok && item["id"] == key {
						current = item
						break
					}
				}
			default:
				return Conflict(0)
			}
		}
		parent, ok := current.(map[string]any)
		if !ok {
			return Conflict(0)
		}
		key := c.Path[len(c.Path)-1]
		value, has := parent[key]
		if has == c.HasAfter && (!has || reflect.DeepEqual(value, c.After)) {
			continue
		}
		if has != c.HadBefore || (has && !reflect.DeepEqual(value, c.Before)) {
			if key == "text" && len(c.Path) == 3 && c.Path[0] == "nodes" && has && c.HadBefore && c.HasAfter {
				if merged, ok := mergeTextValue(c.Before, c.After, value); ok {
					parent[key] = merged
					continue
				}
			}
			if key == "children" && has && c.HadBefore && c.HasAfter {
				merged, ok := mergeChildren(c.Before, c.After, value)
				if ok {
					parent[key] = merged
					continue
				}
			}
			return Conflict(0)
		}
		if c.HasAfter {
			parent[key] = c.After
		} else {
			delete(parent, key)
		}
	}
	return nil
}
func mergeChildren(before, after, current any) ([]any, bool) {
	lists := make([][]string, 0, 3)
	for _, v := range []any{before, after, current} {
		arr, ok := v.([]any)
		if !ok {
			return nil, false
		}
		list := []string{}
		seen := map[string]bool{}
		for _, item := range arr {
			s, ok := item.(string)
			if !ok || seen[s] {
				return nil, false
			}
			seen[s] = true
			list = append(list, s)
		}
		lists = append(lists, list)
	}
	b, a, c := lists[0], lists[1], lists[2]
	contains := func(list []string, value string) bool {
		for _, s := range list {
			if s == value {
				return true
			}
		}
		return false
	}
	filter := func(list, other []string) []string {
		r := []string{}
		for _, s := range list {
			if contains(other, s) {
				r = append(r, s)
			}
		}
		return r
	}
	if !reflect.DeepEqual(filter(b, a), filter(a, b)) || !reflect.DeepEqual(filter(b, c), filter(c, b)) {
		return nil, false
	}
	result := []string{}
	for _, s := range c {
		if !contains(b, s) || contains(a, s) {
			result = append(result, s)
		}
	}
	index := func(value string) int {
		for i, s := range result {
			if s == value {
				return i
			}
		}
		return -1
	}
	for i, s := range a {
		if contains(b, s) || contains(result, s) {
			continue
		}
		at := -1
		for _, next := range a[i+1:] {
			if at = index(next); at >= 0 {
				break
			}
		}
		if at < 0 {
			for j := i - 1; j >= 0; j-- {
				if idx := index(a[j]); idx >= 0 {
					at = idx + 1
					break
				}
			}
		}
		if at < 0 {
			at = len(result)
		}
		result = append(result, "")
		copy(result[at+1:], result[at:])
		result[at] = s
	}
	out := []any{}
	for _, s := range result {
		out = append(out, s)
	}
	return out, true
}

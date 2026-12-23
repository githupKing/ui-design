package domain

import "encoding/json"

// ReleaseArea builds a standalone read-only document from the saved scene, never
// from a client-supplied set of nodes. An invalid selection must not widen scope.
func (v *SceneValidator) ReleaseArea(raw json.RawMessage, rootID string) (json.RawMessage, string, error) {
	var doc struct {
		SchemaVersion int                       `json:"schemaVersion"`
		Nodes         map[string]map[string]any `json:"nodes"`
		Styles        map[string]map[string]any `json:"styles"`
		Variables     map[string]any            `json:"variables"`
		Slices        map[string]map[string]any `json:"slices"`
		Pages         []struct {
			ID string `json:"id"`
		} `json:"pages"`
	}
	if err := json.Unmarshal(raw, &doc); err != nil {
		return nil, "", invalidScene()
	}
	root := doc.Nodes[rootID]
	if root == nil || (root["type"] != "frame" && root["type"] != "group") {
		return nil, "", Invalid("请在该版本中选择画板、区域或组合")
	}
	name, _ := root["name"].(string)
	pageID, _ := root["parentId"].(string)
	topLevel := doc.Nodes[pageID] == nil
	modes := map[string]any{}
	for id, depth := rootID, 0; doc.Nodes[id] != nil; depth++ {
		if depth > v.maxDepth {
			return nil, "", invalidScene()
		}
		n := doc.Nodes[id]
		if n["visible"] == false {
			return nil, "", Invalid("请先显示交付区域及其父级")
		}
		local, _ := n["variableModes"].(map[string]any)
		for k, m := range local {
			if _, set := modes[k]; !set {
				modes[k] = m
			}
		}
		pageID, _ = n["parentId"].(string)
		id = pageID
	}
	validPage := false
	for _, p := range doc.Pages {
		if p.ID == pageID {
			validPage = true
		}
	}
	if !validPage {
		return nil, "", invalidScene()
	}
	nodes := map[string]map[string]any{}
	styles := map[string]any{}
	pending := []string{rootID}
	needed := []string{}
	for len(pending) > 0 {
		id := pending[len(pending)-1]
		pending = pending[:len(pending)-1]
		n := doc.Nodes[id]
		if n == nil || nodes[id] != nil {
			return nil, "", invalidScene()
		}
		nodes[id] = n
		children, _ := n["children"].([]any)
		for _, child := range children {
			key, _ := child.(string)
			if doc.Nodes[key]["parentId"] != id {
				return nil, "", invalidScene()
			}
			pending = append(pending, key)
		}
		for _, field := range []string{"colorStyleId", "textStyleId", "gridStyleId", "effectStyleId", "strokeStyleId"} {
			if key, ok := n[field].(string); ok {
				style := doc.Styles[key]
				delete(style, "library")
				styles[key] = style
			}
		}
		bindings, _ := n["variableBindings"].(map[string]any)
		for _, binding := range bindings {
			if key, ok := binding.(string); ok {
				needed = append(needed, key)
			}
		}
		if widget, ok := n["prototypeWidget"].(map[string]any); ok {
			if key, ok := widget["variableId"].(string); ok {
				needed = append(needed, key)
			}
		}
		// Instances are materialized nodes. Detach authoring references to masters,
		// swaps and prototype destinations which may belong to private pages.
		for _, field := range []string{"instance", "component", "componentProperties", "componentVariant", "exposedInstances", "componentInfo", "library", "interactions"} {
			delete(n, field)
		}
	}
	for _, n := range nodes {
		trimConnector(n, func(id string) bool { return nodes[id] != nil })
	}
	root["parentId"] = pageID
	delete(root, "layoutItem")
	if len(modes) > 0 {
		root["variableModes"] = modes
	}
	out := map[string]any{"schemaVersion": doc.SchemaVersion, "nodes": nodes, "styles": styles,
		"pages": []any{map[string]any{"id": pageID, "name": "交付区域", "children": []string{rootID}}}}
	// Page slices are meaningful only when their complete bounds are inside
	// an axis-aligned top-level selection. Node export settings are always retained.
	if topLevel && root["rotation"] == float64(0) {
		num := func(n map[string]any, key string) float64 { x, _ := n[key].(float64); return x }
		x, y := num(root, "x"), num(root, "y")
		slices := map[string]any{}
		for key, s := range doc.Slices {
			sx, sy := num(s, "x"), num(s, "y")
			if s["pageId"] == pageID && sx >= x && sy >= y && sx+num(s, "width") <= x+num(root, "width") && sy+num(s, "height") <= y+num(root, "height") {
				slices[key] = s
			}
		}
		if len(slices) > 0 {
			out["slices"] = slices
		}
	}
	// Keep only used tokens, aliases and their collections. Apply ancestor modes
	// on the new root before pruning unrelated mode overrides.
	if len(needed) > 0 {
		items, _ := doc.Variables["items"].(map[string]any)
		collections, _ := doc.Variables["collections"].(map[string]any)
		used, sets := map[string]any{}, map[string]any{}
		for len(needed) > 0 {
			id := needed[len(needed)-1]
			needed = needed[:len(needed)-1]
			if used[id] != nil {
				continue
			}
			item, ok := items[id].(map[string]any)
			if !ok {
				return nil, "", invalidScene()
			}
			delete(item, "library")
			used[id] = item
			if key, ok := item["collectionId"].(string); ok && key != "" && key != "default" {
				c, _ := collections[key].(map[string]any)
				delete(c, "library")
				sets[key] = c
			}
			values, _ := item["values"].(map[string]any)
			for _, value := range values {
				if a, ok := value.(map[string]any); ok {
					if alias, ok := a["alias"].(string); ok {
						needed = append(needed, alias)
					}
				}
			}
		}
		doc.Variables["items"] = used
		doc.Variables["collections"] = sets
		out["variables"] = doc.Variables
		for _, node := range nodes {
			local, _ := node["variableModes"].(map[string]any)
			for k := range local {
				if k != "default" && sets[k] == nil {
					delete(local, k)
				}
			}
			if len(local) == 0 {
				delete(node, "variableModes")
			}
		}
	} else {
		for _, node := range nodes {
			delete(node, "variableModes")
		}
	}
	result, err := json.Marshal(out)
	if err != nil {
		return nil, "", err
	}
	if err = v.ValidateStructure(result); err != nil {
		return nil, "", err
	}
	return result, name, nil
}

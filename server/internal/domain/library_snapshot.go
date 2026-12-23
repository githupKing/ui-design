package domain

import (
	"encoding/json"
	"sort"
)

// PublishedLibrary returns only resource definitions and their dependency closure.
// It never grants access to unrelated page content or development assignments.
func PublishedLibrary(raw json.RawMessage) (json.RawMessage, map[string]bool, error) {
	var doc map[string]any
	if e := json.Unmarshal(raw, &doc); e != nil {
		return nil, nil, e
	}
	nodes, _ := doc["nodes"].(map[string]any)
	styles, _ := doc["styles"].(map[string]any)
	variables, _ := doc["variables"].(map[string]any)
	items, _ := variables["items"].(map[string]any)
	collections, _ := variables["collections"].(map[string]any)
	kept := map[string]bool{}
	var add func(string)
	add = func(id string) {
		if kept[id] {
			return
		}
		n, ok := nodes[id].(map[string]any)
		if !ok {
			return
		}
		kept[id] = true
		children, _ := n["children"].([]any)
		for _, child := range children {
			if id, ok := child.(string); ok {
				add(id)
			}
		}
	}
	for id, value := range nodes {
		n := value.(map[string]any)
		if n["component"] == true {
			add(id)
		}
	}
	// A variant set container is a public dependency; its unrelated children are excluded.
	for id := range kept {
		n := nodes[id].(map[string]any)
		if variant, ok := n["componentVariant"].(map[string]any); ok {
			if set, ok := variant["setId"].(string); ok && nodes[set] != nil {
				kept[set] = true
			}
		}
	}
	usedStyles, usedVars, usedCollections := map[string]bool{}, map[string]bool{}, map[string]bool{}
	for id, value := range styles {
		v := value.(map[string]any)
		if v["published"] == true && v["library"] == nil {
			usedStyles[id] = true
		}
	}
	for id, value := range items {
		v := value.(map[string]any)
		if v["published"] == true && v["library"] == nil {
			usedVars[id] = true
		}
	}
	var scan func(any)
	scan = func(value any) {
		switch v := value.(type) {
		case map[string]any:
			for key, val := range v {
				switch key {
				case "variableId":
					if id, ok := val.(string); ok {
						usedVars[id] = true
					}
				case "variableBindings":
					if bindings, ok := val.(map[string]any); ok {
						for _, b := range bindings {
							if id, ok := b.(string); ok {
								usedVars[id] = true
							}
						}
					}
				case "variableModes":
					if modes, ok := val.(map[string]any); ok {
						for id := range modes {
							usedCollections[id] = true
						}
					}
				case "colorStyleId", "textStyleId", "gridStyleId", "effectStyleId", "strokeStyleId":
					if id, ok := val.(string); ok {
						usedStyles[id] = true
					}
				}
				scan(val)
			}
		case []any:
			for _, v := range v {
				scan(v)
			}
		}
	}
	assets := map[string]bool{}
	outNodes := map[string]any{}
	roots := []string{}
	for id := range kept {
		n := nodes[id].(map[string]any)
		delete(n, "library")
		for _, key := range []string{"developmentStatus", "developmentAssignee", "developmentDueDate", "developmentRevision"} {
			delete(n, key)
		}
		if asset, ok := n["assetId"].(string); ok {
			assets[asset] = true
		}
		children := []string{}
		for _, v := range n["children"].([]any) {
			child := v.(string)
			if kept[child] {
				children = append(children, child)
			}
		}
		trimConnector(n, func(id string) bool { return kept[id] })
		n["children"] = children
		if interactions, ok := n["interactions"].([]any); ok {
			filtered := []any{}
			for _, v := range interactions {
				a := v.(map[string]any)
				target, _ := a["targetId"].(string)
				alternative, _ := a["elseTargetId"].(string)
				if (target == "" || kept[target]) && (alternative == "" || kept[alternative]) {
					filtered = append(filtered, a)
				}
			}
			n["interactions"] = filtered
		}
		parent, _ := n["parentId"].(string)
		if !kept[parent] { // Preserve collection modes inherited from a private ancestor without copying that ancestor.
			chain := []map[string]any{}
			for p := parent; nodes[p] != nil; {
				a := nodes[p].(map[string]any)
				chain = append(chain, a)
				p, _ = a["parentId"].(string)
			}
			modes := map[string]any{}
			for i := len(chain) - 1; i >= 0; i-- {
				if m, ok := chain[i]["variableModes"].(map[string]any); ok {
					for k, v := range m {
						modes[k] = v
					}
				}
			}
			if m, ok := n["variableModes"].(map[string]any); ok {
				for k, v := range m {
					modes[k] = v
				}
			}
			if len(modes) > 0 {
				n["variableModes"] = modes
			}
			n["parentId"] = "published_resources"
			roots = append(roots, id)
		}
		scan(n)
		outNodes[id] = n
	}
	var alias func(string)
	seen := map[string]bool{}
	alias = func(id string) {
		if seen[id] {
			return
		}
		seen[id] = true
		v, ok := items[id].(map[string]any)
		if !ok {
			return
		}
		usedVars[id] = true
		if c, ok := v["collectionId"].(string); ok {
			usedCollections[c] = true
		}
		values, _ := v["values"].(map[string]any)
		for _, value := range values {
			if a, ok := value.(map[string]any); ok {
				if id, ok := a["alias"].(string); ok {
					alias(id)
				}
			}
		}
	}
	for id := range usedVars {
		alias(id)
	}
	outStyles := map[string]any{}
	for id := range usedStyles {
		if v, ok := styles[id].(map[string]any); ok {
			delete(v, "library")
			outStyles[id] = v
		}
	}
	sort.Strings(roots)
	result := map[string]any{"schemaVersion": doc["schemaVersion"], "pages": []any{map[string]any{"id": "published_resources", "name": "Published resources", "children": roots}}, "nodes": outNodes, "styles": outStyles}
	if variables != nil {
		outItems := map[string]any{}
		for id := range usedVars {
			if v, ok := items[id].(map[string]any); ok {
				delete(v, "library")
				outItems[id] = v
			}
		}
		outCollections := map[string]any{}
		for id := range usedCollections {
			if v, ok := collections[id].(map[string]any); ok {
				delete(v, "library")
				outCollections[id] = v
			}
		}
		result["variables"] = map[string]any{"modes": variables["modes"], "mode": variables["mode"], "items": outItems, "collections": outCollections}
	}
	data, e := json.Marshal(result)
	return data, assets, e
}

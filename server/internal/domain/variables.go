package domain

import (
	"encoding/json"
	"regexp"
	"strings"
	"unicode/utf8"
)

type sceneVariable struct {
	Name         string                     `json:"name"`
	Type         string                     `json:"type"`
	CollectionID string                     `json:"collectionId"`
	Values       map[string]json.RawMessage `json:"values"`
}
type variableCollection struct {
	Name  string   `json:"name"`
	Modes []string `json:"modes"`
	Mode  string   `json:"mode"`
}
type sceneVariables struct {
	Modes       []string                      `json:"modes"`
	Mode        string                        `json:"mode"`
	Items       map[string]sceneVariable      `json:"items"`
	Collections map[string]variableCollection `json:"collections"`
}

func (v *sceneVariables) collection(id string) (variableCollection, bool) {
	if id == "" || id == "default" {
		return variableCollection{Modes: v.Modes, Mode: v.Mode}, true
	}
	c, ok := v.Collections[id]
	return c, ok
}

var variableKinds = map[string]string{"fill": "color", "stroke": "color", "textColor": "color", "textContent": "string", "radius": "number", "opacity": "number", "width": "number", "height": "number", "fontSize": "number", "gap": "number", "visible": "boolean", "fontFamily": "string", "lineHeight": "number", "letterSpacing": "number", "paragraphSpacing": "number", "strokeWidth": "number", "paddingTop": "number", "paddingRight": "number", "paddingBottom": "number", "paddingLeft": "number", "lineGap": "number"}
var variableLimits = map[string][2]float64{"radius": {0, 10000}, "opacity": {0, 1}, "width": {0, 100000}, "height": {0, 100000}, "fontSize": {1, 1000}, "gap": {0, 10000}, "strokeWidth": {0, 1000}, "lineHeight": {1, 2000}, "letterSpacing": {-100, 1000}, "paragraphSpacing": {0, 10000}, "paddingTop": {0, 10000}, "paddingRight": {0, 10000}, "paddingBottom": {0, 10000}, "paddingLeft": {0, 10000}, "lineGap": {0, 10000}}

func variableAlias(raw json.RawMessage) string {
	var value struct {
		Alias string `json:"alias"`
	}
	if json.Unmarshal(raw, &value) == nil {
		return value.Alias
	}
	return ""
}
func variableUses(vars *sceneVariables, id, target string) bool {
	seen := map[string]bool{}
	var visit func(string) bool
	visit = func(key string) bool {
		if key == target {
			return true
		}
		if seen[key] {
			return false
		}
		seen[key] = true
		for _, raw := range vars.Items[key].Values {
			if alias := variableAlias(raw); alias != "" && visit(alias) {
				return true
			}
		}
		return false
	}
	return visit(id)
}
func validateVariables(graph sceneGraph) error {
	vars := graph.Variables
	if vars == nil {
		for _, n := range graph.Nodes {
			if len(n.VariableBindings) > 0 || len(n.VariableModes) > 0 {
				return invalidScene()
			}
		}
		return nil
	}
	if _, exists := vars.Collections["default"]; exists {
		return invalidScene()
	}
	validCollection := func(c variableCollection) bool {
		for _, mode := range c.Modes {
			if mode == c.Mode {
				return true
			}
		}
		return false
	}
	if !validCollection(variableCollection{Modes: vars.Modes, Mode: vars.Mode}) {
		return invalidScene()
	}
	for _, c := range vars.Collections {
		if !validCollection(c) {
			return invalidScene()
		}
	}
	color := regexp.MustCompile(`^#[0-9a-fA-F]{8}$`)
	active := map[string]bool{}
	cache := map[string][]json.RawMessage{}
	depths := map[string]int{}
	var visit func(string) ([]json.RawMessage, error)
	visit = func(id string) ([]json.RawMessage, error) {
		if active[id] || len(active) >= 64 {
			return nil, invalidScene()
		}
		if result, ok := cache[id]; ok {
			return result, nil
		}
		v, ok := vars.Items[id]
		if !ok {
			return nil, invalidScene()
		}
		col, ok := vars.collection(v.CollectionID)
		if !ok || len(v.Values) != len(col.Modes) {
			return nil, invalidScene()
		}
		active[id] = true
		values := []json.RawMessage{}
		depth := 1
		for _, mode := range col.Modes {
			raw, ok := v.Values[mode]
			if !ok {
				return nil, invalidScene()
			}
			if alias := variableAlias(raw); alias != "" {
				target, ok := vars.Items[alias]
				if !ok || target.Type != v.Type {
					return nil, invalidScene()
				}
				next, err := visit(alias)
				if err != nil {
					return nil, err
				}
				values = append(values, next...)
				if depths[alias]+1 > depth {
					depth = depths[alias] + 1
				}
				continue
			}
			if string(raw) == "null" {
				return nil, invalidScene()
			}
			switch v.Type {
			case "number":
				var value float64
				if json.Unmarshal(raw, &value) != nil {
					return nil, invalidScene()
				}
			case "boolean":
				var value bool
				if json.Unmarshal(raw, &value) != nil {
					return nil, invalidScene()
				}
			case "string", "color":
				var value string
				if json.Unmarshal(raw, &value) != nil || v.Type == "color" && !color.MatchString(value) {
					return nil, invalidScene()
				}
			default:
				return nil, invalidScene()
			}
			values = append(values, raw)
		}
		delete(active, id)
		if depth > 64 {
			return nil, invalidScene()
		}
		depths[id] = depth
		unique := map[string]bool{}
		result := []json.RawMessage{}
		for _, v := range values {
			if !unique[string(v)] {
				unique[string(v)] = true
				result = append(result, v)
			}
		}
		cache[id] = result
		return result, nil
	}
	for id := range vars.Items {
		if _, err := visit(id); err != nil {
			return err
		}
	}
	for _, n := range graph.Nodes {
		for id, mode := range n.VariableModes {
			col, ok := vars.collection(id)
			if !ok {
				return invalidScene()
			}
			found := false
			for _, m := range col.Modes {
				if m == mode {
					found = true
				}
			}
			if !found {
				return invalidScene()
			}
		}
		for field, id := range n.VariableBindings {
			v, ok := vars.Items[id]
			if !ok || v.Type != variableKinds[field] {
				return invalidScene()
			}
			isText := field == "textColor" || field == "textContent" || field == "fontSize" || field == "fontFamily" || field == "lineHeight" || field == "letterSpacing" || field == "paragraphSpacing"
			isLayout := field == "gap" || field == "lineGap" || strings.HasPrefix(field, "padding")
			if isText && n.Type != "text" || isLayout && (n.Type != "frame" || len(n.Layout) == 0 || string(n.Layout) == "null") || field == "width" && (n.Type == "group" || n.TextAutoWidth) || field == "height" && (n.Type == "group" || n.Type == "line" || n.TextAutoHeight || n.TextAutoWidth) {
				return invalidScene()
			}
			for _, raw := range cache[id] {
				if v.Type == "number" {
					var value float64
					if json.Unmarshal(raw, &value) != nil {
						return invalidScene()
					}
					bounds := variableLimits[field]
					if value < bounds[0] || value > bounds[1] {
						return invalidScene()
					}
				}
				if field == "fontFamily" {
					var value string
					if json.Unmarshal(raw, &value) != nil || strings.TrimSpace(value) == "" || utf8.RuneCountInString(value) > 120 {
						return invalidScene()
					}
				}
			}
		}
	}
	return nil
}

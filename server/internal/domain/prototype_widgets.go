package domain

import "encoding/json"

type sceneWidget struct {
	Kind                 string          `json:"kind"`
	Value                json.RawMessage `json:"value"`
	VariableID           string          `json:"variableId"`
	Min, Max             *float64
	MinLength, MaxLength *int
	Options              []struct{ Value, Label, Parent string } `json:"options"`
	Columns              []string                                `json:"columns"`
	Rows                 [][]string                              `json:"rows"`
	Values               []float64                               `json:"values"`
}

func validatePrototypeWidgets(doc sceneGraph) error {
	for _, n := range doc.Nodes {
		w := n.PrototypeWidget
		if w == nil {
			continue
		}
		if n.Type != "frame" {
			return Invalid("原型控件需要容器图层")
		}
		kind := "string"
		if w.Kind == "checkbox" || w.Kind == "switch" {
			kind = "boolean"
		} else if w.Kind == "slider" || w.Kind == "panel" {
			kind = "number"
		}
		var value any
		if json.Unmarshal(w.Value, &value) != nil {
			return Invalid("原型控件值无效")
		}
		valid := false
		switch kind {
		case "boolean":
			_, valid = value.(bool)
		case "number":
			_, valid = value.(float64)
		default:
			_, valid = value.(string)
		}
		if !valid {
			return Invalid("原型控件值类型不匹配")
		}
		if w.VariableID != "" {
			if doc.Variables == nil || doc.Variables.Items[w.VariableID].Type != kind {
				return Invalid("原型控件变量无效")
			}
		}
		min, max := 0.0, 100.0
		if w.Min != nil {
			min = *w.Min
		}
		if w.Max != nil {
			max = *w.Max
		}
		if min > max {
			return Invalid("控件数值范围无效")
		}
		low, high := 0, 10000
		if w.MinLength != nil {
			low = *w.MinLength
		}
		if w.MaxLength != nil {
			high = *w.MaxLength
		}
		if low > high {
			return Invalid("控件文本长度范围无效")
		}
		if w.Kind == "table" {
			for _, r := range w.Rows {
				if len(r) != len(w.Columns) {
					return Invalid("表格每行需要匹配列数")
				}
			}
		}
		if w.Kind == "chart" && len(w.Values) != len(w.Options) {
			return Invalid("图表数据与标签数量不一致")
		}
		parents := map[string]string{}
		for _, o := range w.Options {
			if _, ok := parents[o.Value]; ok {
				return Invalid("控件选项值重复")
			}
			parents[o.Value] = o.Parent
		}
		for id, p := range parents {
			seen := map[string]bool{id: true}
			for p != "" {
				next, ok := parents[p]
				if !ok || seen[p] || len(seen) >= 16 {
					return Invalid("树形选项循环、父级丢失或超过 16 层")
				}
				seen[p] = true
				p = next
			}
		}
	}
	return nil
}

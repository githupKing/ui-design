package domain

import (
	"encoding/json"
	"regexp"
)

type prototypeValue struct {
	VariableID string
	Value      json.RawMessage
}
type prototypeCondition struct {
	VariableID string
	Value      json.RawMessage
	Operator   string
}
type prototypeInteraction struct {
	URL                                     *string
	ScrollMargin                            *int
	Trigger, Action, TargetID, ElseTargetID string
	Assignment                              *prototypeValue
	Condition                               *prototypeCondition
}

func validatePrototype(doc sceneGraph) error {
	frames := map[string]bool{}
	for _, p := range doc.Pages {
		for _, id := range p.Children {
			if doc.Nodes[id].Type == "frame" {
				frames[id] = true
			}
		}
	}
	if doc.Prototype != nil && !frames[doc.Prototype.StartFrameID] {
		return Invalid("原型起始画板不存在")
	}
	validValue := func(id string, raw json.RawMessage, assignment bool) bool {
		if doc.Variables == nil {
			return false
		}
		variable, ok := doc.Variables.Items[id]
		if !ok {
			return false
		}
		if variable.Type == "number" {
			var value float64
			if json.Unmarshal(raw, &value) != nil || string(raw) == "null" {
				return false
			}
			if assignment {
				limits := variableLimits
				for _, n := range doc.Nodes {
					for field, key := range n.VariableBindings {
						if variableUses(doc.Variables, key, id) {
							if bounds, ok := limits[field]; ok && (value < bounds[0] || value > bounds[1]) {
								return false
							}
						}
					}
				}
			}
		} else if variable.Type == "boolean" {
			var value bool
			if json.Unmarshal(raw, &value) != nil || string(raw) == "null" {
				return false
			}
		} else {
			var value string
			if json.Unmarshal(raw, &value) != nil || string(raw) == "null" {
				return false
			}
			if variable.Type == "color" && !regexp.MustCompile(`^#[0-9a-fA-F]{8}$`).MatchString(value) {
				return false
			}
		}
		return true
	}
	boardOf := func(id string) string {
		for depth := 0; depth <= 32; depth++ {
			if frames[id] {
				return id
			}
			n, ok := doc.Nodes[id]
			if !ok {
				break
			}
			id = n.ParentID
		}
		return ""
	}
	for _, n := range doc.Nodes {
		triggers := map[string]bool{}
		for _, a := range n.Interactions {
			if triggers[a.Trigger] {
				return Invalid("原型触发条件不能重复")
			}
			triggers[a.Trigger] = true
			if a.Action == "setVariable" && a.Assignment == nil {
				return Invalid("变量动作缺少赋值")
			}
			if a.Assignment != nil && !validValue(a.Assignment.VariableID, a.Assignment.Value, true) {
				return Invalid("原型变量赋值无效")
			}
			if a.Condition != nil {
				if !validValue(a.Condition.VariableID, a.Condition.Value, false) {
					return Invalid("原型条件变量无效")
				}
				if a.Condition.Operator != "eq" && a.Condition.Operator != "neq" && doc.Variables.Items[a.Condition.VariableID].Type != "number" {
					return Invalid("大小比较仅支持数值变量")
				}
			}
			if a.ElseTargetID != "" && (a.Condition == nil || !frames[a.ElseTargetID]) {
				return Invalid("原型条件分支画板不存在")
			}
			if a.Trigger == "afterDelay" && !frames[n.ID] {
				return Invalid("延时触发仅支持顶层画板")
			}
			if (a.Action == "navigate" || a.Action == "overlay") && !frames[a.TargetID] {
				return Invalid("原型目标画板不存在")
			}
			if a.Action == "scrollTo" {
				root := boardOf(n.ID)
				if root == "" || a.TargetID == root || a.TargetID == n.ID || boardOf(a.TargetID) != root {
					return Invalid("滚动目标必须在同一画板内")
				}
			} else if a.ScrollMargin != nil {
				return Invalid("滚动边距只适用于滚动动作")
			}
			if a.Action == "openUrl" {
				if a.Trigger != "click" || a.URL == nil || !validTextLink(*a.URL) || a.TargetID != "" {
					return Invalid("外部链接需要有效的网页地址和点击触发")
				}
			} else if a.URL != nil {
				return Invalid("当前动作无需网页地址")
			}
			if (a.Action == "back" || a.Action == "closeOverlay" || a.Action == "setVariable") && a.TargetID != "" {
				return Invalid("此原型动作不支持目标画板")
			}
		}
	}
	return nil
}

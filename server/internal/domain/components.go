package domain

import (
	"encoding/json"
	"slices"
	"strings"
)

func validateComponents(graph sceneGraph) error {
	var tree func(string) []string
	tree = func(id string) []string {
		ids := []string{id}
		for _, child := range graph.Nodes[id].Children {
			ids = append(ids, tree(child)...)
		}
		return ids
	}
	owned, variants := map[string]bool{}, map[string]bool{}
	for _, node := range graph.Nodes {
		descendants := tree(node.ID)
		descendantSet := map[string]bool{}
		for _, id := range descendants[1:] {
			descendantSet[id] = true
		}
		if node.Component || node.Instance != nil {
			for _, id := range descendants[1:] {
				child := graph.Nodes[id]
				if child.Component || ((node.Instance != nil || graph.SchemaVersion < 3) && child.Instance != nil) {
					return invalidScene()
				}
			}
		}
		exposed := map[string]bool{}
		for _, id := range node.ExposedInstances {
			if !node.Component || !descendantSet[id] || graph.Nodes[id].Instance == nil || exposed[id] {
				return invalidScene()
			}
			exposed[id] = true
		}
		if node.ComponentProperties != nil {
			if !node.Component {
				return invalidScene()
			}
			ids, names := map[string]bool{}, map[string]bool{}
			for _, p := range node.ComponentProperties {
				target, ok := graph.Nodes[p.TargetID]
				name := strings.TrimSpace(p.Name)
				if !ok || !descendantSet[p.TargetID] || ids[p.ID] || names[name] || name == "" || p.Type == "text" && target.Type != "text" || p.Type == "instance" && target.Instance == nil {
					return invalidScene()
				}
				if p.PreferredValues != nil && p.Type != "instance" {
					return invalidScene()
				}
				for _, id := range p.PreferredValues {
					main, ok := graph.Nodes[id]
					if !ok || !main.Component || main.Type != target.Type {
						return invalidScene()
					}
				}
				ids[p.ID] = true
				names[name] = true
			}
		}
		if node.ComponentVariant != nil {
			key, _ := json.Marshal(node.ComponentVariant)
			if !node.Component || variants[string(key)] {
				return invalidScene()
			}
			variants[string(key)] = true
		}
		ref := node.Instance
		if ref == nil {
			continue
		}
		main, ok := graph.Nodes[ref.ComponentID]
		if !ok || !main.Component {
			return invalidScene()
		}
		type segment struct {
			slot    string
			ref     *componentInstance
			sources []string
			parent  *segment
		}
		segments := []*segment{}
		var add func(*componentInstance, *segment, string, int) error
		add = func(r *componentInstance, parent *segment, slot string, depth int) error {
			if depth > 16 {
				return invalidScene()
			}
			seg := &segment{ref: r, parent: parent, slot: slot}
			segments = append(segments, seg)
			var scan func(string) error
			scan = func(id string) error {
				seg.sources = append(seg.sources, id)
				if swap := r.Swaps[id]; swap != nil {
					return add(swap, seg, id, depth+1)
				}
				for _, child := range graph.Nodes[id].Children {
					if err := scan(child); err != nil {
						return err
					}
				}
				return nil
			}
			return scan(r.ComponentID)
		}
		if err := add(ref, nil, "", 0); err != nil {
			return err
		}
		if ref.Mapping[main.ID] != node.ID {
			return invalidScene()
		}
		copies := map[string]bool{}
		for _, id := range descendants {
			copies[id] = true
		}
		used := 0
		for _, seg := range segments {
			r := seg.ref
			sources := map[string]bool{}
			for _, id := range seg.sources {
				sources[id] = true
			}
			for slot, swap := range r.Swaps {
				target, ok := graph.Nodes[slot]
				alternative, exists := graph.Nodes[swap.ComponentID]
				allowed := false
				definition := graph.Nodes[r.ComponentID]
				for _, p := range definition.ComponentProperties {
					if p.Type == "instance" && p.TargetID == slot {
						allowed = true
					}
				}
				for _, id := range definition.ExposedInstances {
					if id == slot {
						allowed = true
					}
				}
				if !sources[slot] || !ok || target.Instance == nil || !exists || !alternative.Component || alternative.Type != target.Type || !allowed || swap.Mapping[swap.ComponentID] != r.Mapping[slot] {
					return invalidScene()
				}
			}
			if len(seg.sources) != len(r.Mapping) {
				return invalidScene()
			}
			for _, source := range seg.sources {
				if r.Swaps[source] != nil {
					continue
				}
				id := r.Mapping[source]
				copy, ok := graph.Nodes[id]
				original, exists := graph.Nodes[source]
				if !ok || !exists || !copies[id] || owned[id] || copy.Type != original.Type {
					return invalidScene()
				}
				owned[id] = true
				used++
				parent := r.Mapping[original.ParentID]
				if seg.slot != "" && source == r.ComponentID {
					parent = seg.parent.ref.Mapping[graph.Nodes[seg.slot].ParentID]
				}
				if id != node.ID && copy.ParentID != parent {
					return invalidScene()
				}
				if len(copy.Children) != len(original.Children) {
					return invalidScene()
				}
				for i, child := range original.Children {
					if copy.Children[i] != r.Mapping[child] {
						return invalidScene()
					}
				}
			}
			for id := range r.TextFields {
				if graph.Nodes[id].Type != "text" || !slices.Contains(r.Overrides[id], "text") {
					return invalidScene()
				}
			}
			for id := range r.Overrides {
				if !sources[id] {
					return invalidScene()
				}
			}
		}

		if used != len(copies) {
			return invalidScene()
		}
	}
	active, done := map[string]bool{}, map[string]bool{}
	var visit func(string, int) error
	visit = func(id string, depth int) error {
		if active[id] || depth > 16 {
			return invalidScene()
		}
		if done[id] {
			return nil
		}
		active[id] = true
		for _, key := range tree(id)[1:] {
			if ref := graph.Nodes[key].Instance; ref != nil {
				if err := visit(ref.ComponentID, depth+1); err != nil {
					return err
				}
				var nested func(*componentInstance, int) error
				nested = func(r *componentInstance, level int) error {
					if level > 16 {
						return invalidScene()
					}
					for _, swap := range r.Swaps {
						if err := visit(swap.ComponentID, depth+level+1); err != nil {
							return err
						}
						if err := nested(swap, level+1); err != nil {
							return err
						}
					}
					return nil
				}
				if err := nested(ref, 0); err != nil {
					return err
				}
			}
		}
		delete(active, id)
		done[id] = true
		return nil
	}
	for _, node := range graph.Nodes {
		if node.Component {
			if err := visit(node.ID, 0); err != nil {
				return err
			}
		}
	}
	return nil
}

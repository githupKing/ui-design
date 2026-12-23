package domain

import (
	"encoding/json"
	"math"
	"sort"
	"strings"
)

type networkAnchor struct {
	VertexID string  `json:"vertexId"`
	EdgeID   string  `json:"edgeId"`
	X        float64 `json:"x"`
	Y        float64 `json:"y"`
}
type networkRef struct {
	EdgeID   string `json:"edgeId"`
	Reversed bool   `json:"reversed"`
}
type networkRegion struct {
	ID    string         `json:"id"`
	Loops [][]networkRef `json:"loops"`
	Fills []struct {
		Visible bool `json:"visible"`
		Stops   []struct {
			Offset float64 `json:"offset"`
		} `json:"stops"`
	} `json:"fills"`
}
type graphVectorPath struct {
	Contours []struct {
		Anchors []json.RawMessage `json:"anchors"`
		Closed  bool              `json:"closed"`
	} `json:"contours"`
	Regions []networkRegion `json:"regions"`
}

// An open stroke may still bound a painted face together with other edges.
// Only call after validVectorNetwork has checked the directed loops.
func (path *graphVectorPath) hasPaintedFace() bool {
	for _, region := range path.Regions {
		if len(region.Loops) == 0 {
			continue
		}
		for _, fill := range region.Fills {
			if fill.Visible {
				return true
			}
		}
	}
	return false
}

func validVectorNetwork(path *graphVectorPath) (int, bool) {
	count, identified, edgeCount := 0, 0, 0
	vertices := map[string]networkAnchor{}
	edges := map[string][2]string{}
	for _, c := range path.Contours {
		parsed := make([]networkAnchor, len(c.Anchors))
		for i, raw := range c.Anchors {
			if json.Unmarshal(raw, &parsed[i]) != nil {
				return 0, false
			}
			a := parsed[i]
			if a.VertexID != "" {
				identified++
				if old, ok := vertices[a.VertexID]; ok && (math.Abs(a.X-old.X) > 1e-6 || math.Abs(a.Y-old.Y) > 1e-6) {
					return 0, false
				}
				vertices[a.VertexID] = a
			}
		}
		for i, a := range parsed {
			if i+1 == len(parsed) && !c.Closed {
				if a.EdgeID != "" {
					return 0, false
				}
				continue
			}
			edgeCount++
			b := parsed[(i+1)%len(parsed)]
			if a.VertexID != "" && a.VertexID == b.VertexID {
				return 0, false
			}
			if a.EdgeID != "" {
				if _, ok := edges[a.EdgeID]; ok {
					return 0, false
				}
				edges[a.EdgeID] = [2]string{a.VertexID, b.VertexID}
			}
		}
		count += len(c.Anchors)
	}
	if count > 4096 || identified != 0 && identified != count || len(edges) != 0 && (len(edges) != edgeCount || identified != count) {
		return 0, false
	}
	if path.Regions == nil {
		return count, true
	}
	if len(edges) != edgeCount || identified != count {
		return 0, false
	}
	ids, keys := map[string]bool{}, map[string]bool{}
	refs := 0
	directed := func(ref networkRef) ([2]string, bool) {
		e, ok := edges[ref.EdgeID]
		if ref.Reversed {
			e = [2]string{e[1], e[0]}
		}
		return e, ok
	}
	for _, region := range path.Regions {
		if ids[region.ID] {
			return 0, false
		}
		ids[region.ID] = true
		canonical := []string{}
		used := map[string]bool{}
		for _, loop := range region.Loops {
			if len(loop) < 2 {
				return 0, false
			}
			refs += len(loop)
			if refs > 16384 {
				return 0, false
			}
			parts := make([]string, len(loop))
			first := 0
			for i, ref := range loop {
				a, ok := directed(ref)
				b, valid := directed(loop[(i+1)%len(loop)])
				if !ok || !valid || a[1] != b[0] || used[ref.EdgeID] {
					return 0, false
				}
				used[ref.EdgeID] = true
				direction := "+"
				if ref.Reversed {
					direction = "-"
				}
				parts[i] = ref.EdgeID + direction
				if parts[i] < parts[first] {
					first = i
				}
			}
			canonical = append(canonical, strings.Join(append(append([]string{}, parts[first:]...), parts[:first]...), "/"))
		}
		sort.Strings(canonical)
		key := strings.Join(canonical, "|")
		if keys[key] {
			return 0, false
		}
		keys[key] = true
		for _, fill := range region.Fills {
			for i, stop := range fill.Stops {
				if i > 0 && stop.Offset < fill.Stops[i-1].Offset {
					return 0, false
				}
			}
		}
	}
	return count, true
}

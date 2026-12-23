package domain

import (
	"bytes"
	"encoding/json"
	"sort"
)

// SyncDelta describes an exact snapshot transition, not a client mutation.
// Whole changed nodes keep structural edits atomic. Large diffs use full sync.
func SyncDelta(before, after []byte) ([]SceneChange, bool) {
	var left, right map[string]borrowedJSON
	if json.Unmarshal(before, &left) != nil || json.Unmarshal(after, &right) != nil || left == nil || right == nil {
		return nil, false
	}
	changes := []SceneChange{}
	appendFields := func(a, b map[string]borrowedJSON, prefix []string, excludeNodes bool) bool {
		keys := map[string]bool{}
		for key := range a {
			keys[key] = true
		}
		for key := range b {
			keys[key] = true
		}
		ordered := make([]string, 0, len(keys))
		for key := range keys {
			ordered = append(ordered, key)
		}
		sort.Strings(ordered)
		for _, key := range ordered {
			if excludeNodes && key == "nodes" {
				continue
			}
			old, had := a[key]
			next, has := b[key]
			if had == has && bytes.Equal(old, next) {
				continue
			}
			path := append(append([]string{}, prefix...), key)
			changes = append(changes, SceneChange{Path: path, HadBefore: had, Before: json.RawMessage(bytes.Clone(old)), HasAfter: has, After: json.RawMessage(bytes.Clone(next))})
			if len(changes) > 512 {
				return false
			}
		}
		return true
	}
	if !appendFields(left, right, nil, true) {
		return nil, false
	}
	var oldNodes, newNodes map[string]borrowedJSON
	if json.Unmarshal(left["nodes"], &oldNodes) != nil || json.Unmarshal(right["nodes"], &newNodes) != nil || oldNodes == nil || newNodes == nil {
		return nil, false
	}
	if !appendFields(oldNodes, newNodes, []string{"nodes"}, false) {
		return nil, false
	}
	encoded, err := json.Marshal(changes)
	if err != nil || len(encoded) > 256<<10 || len(encoded)*5 > len(after)*3 {
		return nil, false
	}
	return changes, true
}

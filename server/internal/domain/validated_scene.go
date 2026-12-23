package domain

import (
	"bytes"
	"encoding/json"
	"maps"
	"sort"

	"github.com/santhosh-tekuri/jsonschema/v6"
)

// ValidatedScene is an immutable, server-created proof of a complete scene.
// Structural/reference edits always repeat complete validation. A scalar edit
// cannot invalidate an unchanged graph; only its complete touched nodes need
// Schema checks. No caller can construct a proof from client-supplied flags.
type ValidatedScene struct {
	validator *SceneValidator
	raw       []byte
	fields    map[string]json.RawMessage
	nodes     map[string]json.RawMessage
	keys      []string
	assets    []string
	version3  bool
}

func (v *SceneValidator) PrepareScene(raw []byte) (*ValidatedScene, error) {
	// PostgreSQL JSONB adds spaces when it materializes JSON. Compare the
	// canonical compact document against the same limit as an operation save.
	var compact bytes.Buffer
	if err := json.Compact(&compact, raw); err != nil {
		return nil, invalidScene()
	}
	raw = compact.Bytes()
	if err := v.ValidateStructure(raw); err != nil {
		return nil, err
	}
	return v.provenScene(raw)
}

func (v *SceneValidator) provenScene(raw []byte) (*ValidatedScene, error) {
	s := &ValidatedScene{validator: v, raw: bytes.Clone(raw)}
	if err := json.Unmarshal(raw, &s.fields); err != nil {
		return nil, err
	}
	if err := json.Unmarshal(s.fields["nodes"], &s.nodes); err != nil {
		return nil, err
	}
	delete(s.fields, "nodes")
	s.version3 = bytes.Equal(bytes.TrimSpace(s.fields["schemaVersion"]), []byte("3"))
	assets := map[string]bool{}
	for id, value := range s.nodes {
		s.keys = append(s.keys, id)
		var n struct {
			AssetID string `json:"assetId"`
		}
		if err := json.Unmarshal(value, &n); err != nil {
			return nil, err
		}
		if n.AssetID != "" {
			assets[n.AssetID] = true
		}
	}
	sort.Strings(s.keys)
	for id := range assets {
		s.assets = append(s.assets, id)
	}
	return s, nil
}

func (s *ValidatedScene) Bytes() []byte               { return bytes.Clone(s.raw) }
func (s *ValidatedScene) Size() int                   { return len(s.raw)*2 + len(s.nodes)*96 }
func (s *ValidatedScene) Assets() []string            { return append([]string{}, s.assets...) }
func (s *ValidatedScene) Uses(v *SceneValidator) bool { return s.validator == v }

// SceneEdit carries exact accepted node replacements, never unverified client
// deltas. Replacements are suitable for an atomic JSONB update inside the file
// row lock. Nil replacements mean that a full structural save is required.
type SceneEdit struct {
	Scene        *ValidatedScene
	Replacements map[string]json.RawMessage
	Delta        []SceneChange
}

func (s *ValidatedScene) Apply(changes []SceneChange) (SceneEdit, error) {
	safe := s.version3 && len(changes) > 0 && len(changes) <= 20000
	for _, c := range changes {
		if len(c.Path) != 3 || c.Path[0] != "nodes" || !c.HadBefore || !c.HasAfter {
			safe = false
			break
		}
		switch c.Path[2] {
		case "x", "y", "width", "height", "rotation", "opacity", "name", "visible", "locked":
		default:
			safe = false
		}
	}
	if !safe {
		raw, err := ApplyValidatedChanges(s.raw, changes, s.validator)
		if err != nil {
			return SceneEdit{}, err
		}
		next, err := s.validator.provenScene(raw)
		if err != nil {
			return SceneEdit{}, err
		}
		delta, ok := SyncDelta(s.raw, raw)
		if !ok {
			delta = nil
		}
		return SceneEdit{Scene: next, Delta: delta}, nil
	}
	values := map[string]any{}
	for _, c := range changes {
		id := c.Path[1]
		if _, ok := values[id]; ok {
			continue
		}
		raw, ok := s.nodes[id]
		if !ok {
			return SceneEdit{}, Conflict(0)
		}
		var n any
		if err := json.Unmarshal(raw, &n); err != nil {
			return SceneEdit{}, err
		}
		values[id] = n
	}
	if err := applyDecodedChanges(map[string]any{"nodes": values}, changes); err != nil {
		return SceneEdit{}, err
	}
	replacements := map[string]json.RawMessage{}
	delta := []SceneChange{}
	for id, value := range values {
		// The unchanged global invariants are graph membership, ancestry, component
		// references, styles, variables, masks, guides and text ranges. The sole
		// graph-level scalar invariant is a line's zero height.
		n := value.(map[string]any)
		if n["type"] == "line" && n["height"] != float64(0) {
			return SceneEdit{}, invalidScene()
		}
		raw, err := json.Marshal(value)
		if err != nil {
			return SceneEdit{}, err
		}
		decoded, err := jsonschema.UnmarshalJSON(bytes.NewReader(raw))
		if err != nil {
			return SceneEdit{}, err
		}
		if err = s.validator.nodeValidation.node.Validate(decoded); err != nil {
			return SceneEdit{}, invalidScene()
		}
		replacements[id] = raw
		delta = append(delta, SceneChange{Path: []string{"nodes", id}, HadBefore: true, Before: json.RawMessage(bytes.Clone(s.nodes[id])), HasAfter: true, After: json.RawMessage(bytes.Clone(raw))})
	}
	next := &ValidatedScene{validator: s.validator, fields: s.fields, nodes: maps.Clone(s.nodes), keys: s.keys, assets: s.assets, version3: true}
	for id, value := range replacements {
		next.nodes[id] = bytes.Clone(value)
	}
	next.raw = next.encode()
	if len(next.raw) > s.validator.maxBytes {
		return SceneEdit{}, &Error{Status: 413, Code: "PAYLOAD_TOO_LARGE", Message: "文档超过大小上限"}
	}
	sort.Slice(delta, func(i, j int) bool { return delta[i].Path[1] < delta[j].Path[1] })
	return SceneEdit{Scene: next, Replacements: replacements, Delta: delta}, nil
}

// Every fragment was decoded and validated before admission. Concatenating the
// immutable fragments avoids reparsing all 10,000 nodes on each mouse movement.
func (s *ValidatedScene) encode() []byte {
	capacity := 1024
	for _, value := range s.nodes {
		capacity += len(value) + 64
	}
	out := make([]byte, 0, capacity)
	out = append(out, '{')
	keys := make([]string, 0, len(s.fields))
	for key := range s.fields {
		keys = append(keys, key)
	}
	sort.Strings(keys)
	for _, key := range keys {
		quoted, _ := json.Marshal(key)
		out = append(out, quoted...)
		out = append(out, ':')
		out = append(out, s.fields[key]...)
		out = append(out, ',')
	}
	out = append(out, `"nodes":{`...)
	for i, key := range s.keys {
		if i > 0 {
			out = append(out, ',')
		}
		quoted, _ := json.Marshal(key)
		out = append(out, quoted...)
		out = append(out, ':')
		out = append(out, s.nodes[key]...)
	}
	return append(out, '}', '}')
}

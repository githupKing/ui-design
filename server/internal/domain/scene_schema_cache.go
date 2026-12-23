package domain

import (
	"bytes"
	"crypto/sha256"
	"encoding/json"
	"sync"

	"github.com/santhosh-tekuri/jsonschema/v6"
)

const validatedNodeCapacity = 32768

type sceneParts struct {
	fields map[string]borrowedJSON
	nodes  map[string]borrowedJSON
}

// Cache only successful, context-free node Schema checks. A content digest,
// rather than a node ID/version, makes edits, imports and other server instances
// safe. No document, permissions or graph checks are cached. The fixed FIFO
// stores only hashes (no design content), and is scoped to this compiled schema.
type nodeValidation struct {
	full, root, node *jsonschema.Schema
	mu               sync.Mutex
	valid            map[[sha256.Size]byte]struct{}
	order            [][sha256.Size]byte
	next             int
}

func newNodeValidation(compiler *jsonschema.Compiler, resource string) (*nodeValidation, error) {
	full, err := compiler.Compile(resource)
	if err != nil {
		return nil, err
	}
	node, err := compiler.Compile(resource + "#/properties/nodes/additionalProperties")
	if err != nil {
		return nil, err
	}
	// Compile the same contract with only the individual node check separated.
	// The root still validates every other field, node keys, types and limits.
	document, err := jsonschema.UnmarshalJSON(bytes.NewReader(sceneSchema))
	if err != nil {
		return nil, err
	}
	document.(map[string]any)["properties"].(map[string]any)["nodes"].(map[string]any)["additionalProperties"] = true
	rootCompiler := jsonschema.NewCompiler()
	if err = rootCompiler.AddResource(resource, document); err != nil {
		return nil, err
	}
	root, err := rootCompiler.Compile(resource)
	if err != nil {
		return nil, err
	}
	return &nodeValidation{full: full, root: root, node: node, valid: make(map[[sha256.Size]byte]struct{}), order: make([][sha256.Size]byte, 0, validatedNodeCapacity)}, nil
}

func (v *nodeValidation) validate(raw []byte) error {
	return v.validateParts(raw, nil)
}

func (v *nodeValidation) validateParts(raw []byte, parts *sceneParts) error {
	if parts == nil {
		parts = &sceneParts{}
		if err := json.Unmarshal(raw, &parts.fields); err != nil || parts.fields == nil {
			return invalidScene()
		}
		if err := json.Unmarshal(parts.fields["nodes"], &parts.nodes); err != nil || parts.nodes == nil {
			return invalidScene()
		}
	}
	fields, nodes := parts.fields, parts.nodes
	// Legacy versions apply extra node constraints at the document root. Keep
	// their original full-schema path; cached node proofs are only for v3.
	if !bytes.Equal(bytes.TrimSpace(fields["schemaVersion"]), []byte("3")) {
		document, err := jsonschema.UnmarshalJSON(bytes.NewReader(raw))
		if err != nil {
			return err
		}
		return v.full.Validate(document)
	}
	document := make(map[string]any, len(fields))
	for key, value := range fields {
		if key == "nodes" {
			continue
		}
		decoded, err := jsonschema.UnmarshalJSON(bytes.NewReader(value))
		if err != nil {
			return err
		}
		document[key] = decoded
	}
	keys := make(map[string]any, len(nodes))
	for id := range nodes {
		keys[id] = nil
	}
	document["nodes"] = keys
	if err := v.root.Validate(document); err != nil {
		return err
	}
	type candidate struct {
		key [sha256.Size]byte
		raw borrowedJSON
	}
	checks := make([]candidate, 0, len(nodes))
	var compact bytes.Buffer
	for _, value := range nodes {
		// Ignore JSONB's whitespace without expanding every unchanged node into
		// maps/interfaces. Key order may miss the cache, but can never bypass it.
		compact.Reset()
		if err := json.Compact(&compact, value); err != nil {
			return err
		}
		checks = append(checks, candidate{sha256.Sum256(compact.Bytes()), value})
	}
	// Batch lookups so concurrent validations do not lock once per layer.
	v.mu.Lock()
	missing := checks[:0]
	for _, c := range checks {
		if _, ok := v.valid[c.key]; !ok {
			missing = append(missing, c)
		}
	}
	v.mu.Unlock()
	for _, c := range missing {
		value, err := jsonschema.UnmarshalJSON(bytes.NewReader(c.raw))
		if err != nil {
			return err
		}
		if err := v.node.Validate(value); err != nil {
			return err
		}
	}
	v.mu.Lock()
	defer v.mu.Unlock()
	for _, c := range missing {
		if _, ok := v.valid[c.key]; ok {
			continue
		}
		if len(v.order) < validatedNodeCapacity {
			v.order = append(v.order, c.key)
		} else {
			delete(v.valid, v.order[v.next])
			v.order[v.next] = c.key
			v.next = (v.next + 1) % validatedNodeCapacity
		}
		v.valid[c.key] = struct{}{}
	}
	return nil
}

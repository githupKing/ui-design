package domain

import (
	"bytes"
	_ "embed"
	"encoding/json"
	"github.com/santhosh-tekuri/jsonschema/v6"
	"unicode/utf16"
)

//go:embed schema/document.schema.json
var sceneSchema []byte

type SceneValidator struct {
	schema                       *jsonschema.Schema
	maxBytes, maxNodes, maxDepth int
	nodeValidation               *nodeValidation
}

func NewSceneValidator(maxBytes, maxNodes, maxDepth int) (*SceneValidator, error) {
	document, err := jsonschema.UnmarshalJSON(bytes.NewReader(sceneSchema))
	if err != nil {
		return nil, err
	}
	compiler := jsonschema.NewCompiler()
	const resource = "https://design.local/schema/document.schema.json"
	if err = compiler.AddResource(resource, document); err != nil {
		return nil, err
	}
	schema, err := compiler.Compile(resource)
	if err != nil {
		return nil, err
	}
	nodes, err := newNodeValidation(compiler, resource)
	if err != nil {
		return nil, err
	}
	return &SceneValidator{schema: schema, maxBytes: maxBytes, maxNodes: maxNodes, maxDepth: maxDepth, nodeValidation: nodes}, nil
}

type aidID struct {
	ID string `json:"id"`
}

func uniqueAidIDs(items []aidID) bool {
	seen := map[string]bool{}
	for _, item := range items {
		if seen[item.ID] {
			return false
		}
		seen[item.ID] = true
	}
	return true
}

type graphNode struct {
	Connector      *diagramConnector `json:"connector"`
	ConnectorShape json.RawMessage   `json:"shape"`
	EllipseArc     *struct {
		Mode string `json:"mode"`
	} `json:"ellipseArc"`
	VariableModes   map[string]string `json:"variableModes"`
	PrototypeWidget *sceneWidget      `json:"prototypeWidget"`
	Layout          json.RawMessage   `json:"layout"`
	Guides          []aidID           `json:"guides"`
	LayoutGrids     []aidID           `json:"layoutGrids"`
	AssetID         string            `json:"assetId"`
	ImageCrop       *struct {
		X      float64 `json:"x"`
		Y      float64 `json:"y"`
		Width  float64 `json:"width"`
		Height float64 `json:"height"`
	} `json:"imageCrop"`
	Mask *struct {
		Type     string `json:"type"`
		SourceID string `json:"sourceId"`
	} `json:"mask"`
	Interactions        []prototypeInteraction `json:"interactions"`
	Boolean             *booleanTree           `json:"boolean"`
	VariableBindings    map[string]string      `json:"variableBindings"`
	TextAutoWidth       bool                   `json:"textAutoWidth"`
	TextAutoName        bool                   `json:"textAutoName"`
	TextEllipsis        bool                   `json:"textEllipsis"`
	TextList            string                 `json:"textList"`
	TextAutoLineHeight  bool                   `json:"textAutoLineHeight"`
	TextAutoHeight      bool                   `json:"textAutoHeight"`
	ID                  string                 `json:"id"`
	Type                string                 `json:"type"`
	ParentID            string                 `json:"parentId"`
	Children            []string               `json:"children"`
	ColorStyleID        string                 `json:"colorStyleId"`
	TextStyleID         string                 `json:"textStyleId"`
	EffectStyleID       string                 `json:"effectStyleId"`
	StrokeStyleID       string                 `json:"strokeStyleId"`
	GridStyleID         string                 `json:"gridStyleId"`
	Height              float64                `json:"height"`
	Component           bool                   `json:"component"`
	ExposedInstances    []string               `json:"exposedInstances"`
	ComponentProperties []componentProperty    `json:"componentProperties"`
	ComponentVariant    *struct {
		SetID  string            `json:"setId"`
		Values map[string]string `json:"values"`
	} `json:"componentVariant"`
	Instance *componentInstance `json:"instance"`
	Path     *graphVectorPath   `json:"path"`
	Paint    struct {
		Fills []struct {
			Type  string `json:"type"`
			Stops []struct {
				Offset float64 `json:"offset"`
			} `json:"stops"`
		} `json:"fills"`
	} `json:"paint"`
	Text *struct {
		Content string `json:"content"`
		Runs    []struct {
			Style struct {
				Href *string `json:"href"`
			} `json:"style"`
			Start int `json:"start"`
			End   int `json:"end"`
		} `json:"runs"`
	} `json:"text"`
	LayoutItem *struct {
		MinWidth  float64 `json:"minWidth"`
		MaxWidth  float64 `json:"maxWidth"`
		MinHeight float64 `json:"minHeight"`
		MaxHeight float64 `json:"maxHeight"`
	} `json:"layoutItem"`
}
type componentInstance struct {
	ComponentID string                        `json:"componentId"`
	Mapping     map[string]string             `json:"mapping"`
	TextFields  map[string][]string           `json:"textFields,omitempty"`
	Overrides   map[string][]string           `json:"overrides"`
	Swaps       map[string]*componentInstance `json:"swaps"`
}
type componentProperty struct {
	ID              string   `json:"id"`
	Name            string   `json:"name"`
	Type            string   `json:"type"`
	TargetID        string   `json:"targetId"`
	PreferredValues []string `json:"preferredValues"`
}
type sceneGraph struct {
	Prototype *struct{ StartFrameID string } `json:"prototype"`
	Slices    map[string]struct {
		ID     string `json:"id"`
		PageID string `json:"pageId"`
	} `json:"slices"`
	Variables     *sceneVariables `json:"variables"`
	SchemaVersion int             `json:"schemaVersion"`
	Pages         []struct {
		Guides   []aidID  `json:"guides"`
		ID       string   `json:"id"`
		Children []string `json:"children"`
	} `json:"pages"`
	Nodes  map[string]graphNode `json:"nodes"`
	Styles map[string]struct {
		Kind  string          `json:"kind"`
		Value json.RawMessage `json:"value"`
	} `json:"styles"`
}

func invalidScene() *Error {
	return &Error{Status: 400, Code: "SCENE_INVALID", Message: "文档结构不合法"}
}

// ValidateStructure checks schema and graph consistency. Asset ownership and
// ready state must additionally be checked inside the future save transaction.
func (v *SceneValidator) ValidateStructure(raw []byte) error {
	return v.validateStructure(raw, nil)
}

func (v *SceneValidator) validateStructure(raw []byte, parts *sceneParts) error {
	if len(raw) > v.maxBytes {
		return &Error{Status: 413, Code: "PAYLOAD_TOO_LARGE", Message: "文档超过大小上限"}
	}
	if v.nodeValidation.validateParts(raw, parts) != nil {
		return invalidScene()
	}
	var graph sceneGraph
	if err := json.Unmarshal(raw, &graph); err != nil {
		return invalidScene()
	}
	if len(graph.Nodes) > v.maxNodes {
		return invalidScene()
	}
	ids := map[string]bool{}
	// Decode each shared stack once, even on documents with many linked instances.
	type styleLimits struct{ glass, backdrop, boxOnly bool }
	limits := map[string]styleLimits{}
	for id, style := range graph.Styles {
		if style.Kind == "effect" || style.Kind == "stroke" {
			var layers []struct {
				Type  string
				Sides []float64
				Align string
			}
			if json.Unmarshal(style.Value, &layers) != nil || len(layers) == 0 {
				return invalidScene()
			}
			var l styleLimits
			for _, layer := range layers {
				l.glass = l.glass || layer.Type == "glass"
				l.backdrop = l.backdrop || layer.Type == "backgroundBlur"
				l.boxOnly = l.boxOnly || len(layer.Sides) > 0 || layer.Align == "inside" || layer.Align == "outside"
			}
			limits[id] = l
		}
		if style.Kind == "grid" {
			var grids []aidID
			if json.Unmarshal(style.Value, &grids) != nil || !uniqueAidIDs(grids) {
				return invalidScene()
			}
		}
	}
	for _, page := range graph.Pages {
		if ids[page.ID] || !uniqueAidIDs(page.Guides) {
			return invalidScene()
		}
		ids[page.ID] = true
	}
	for key, slice := range graph.Slices {
		if key != slice.ID || ids[key] || !pageExists(graph, slice.PageID) {
			return invalidScene()
		}
		ids[key] = true
	}
	for id, n := range graph.Nodes {
		if id != n.ID || ids[id] || !uniqueAidIDs(n.Guides) || !uniqueAidIDs(n.LayoutGrids) {
			return invalidScene()
		}
		ids[id] = true
		if c := n.ImageCrop; c != nil && (n.AssetID == "" || c.X+c.Width > 1+1e-7 || c.Y+c.Height > 1+1e-7) {
			return invalidScene()
		}
		if m := n.Mask; m != nil {
			source, ok := graph.Nodes[m.SourceID]
			child := false
			for _, key := range n.Children {
				if key == m.SourceID {
					child = true
				}
			}
			if (n.Type != "frame" && n.Type != "group") || !ok || source.ParentID != id || !child || (m.Type == "vector" && ((source.Type != "rect" && source.Type != "ellipse" && source.Type != "path") || (source.EllipseArc != nil && source.EllipseArc.Mode == "arc"))) {
				return invalidScene()
			}
		}
		if n.Type == "line" && n.Height != 0 {
			return invalidScene()
		}
		if n.EffectStyleID != "" || n.StrokeStyleID != "" {
			box := n.Type == "frame" || n.Type == "image" || n.Type == "rect"
			if id := n.EffectStyleID; id != "" {
				l := limits[id]
				if graph.Styles[id].Kind != "effect" || (l.glass && !box && n.Type != "ellipse") || (l.backdrop && (n.Type == "text" || n.Type == "group" || n.Type == "line")) {
					return invalidScene()
				}
			}
			if id := n.StrokeStyleID; id != "" {
				if graph.Styles[id].Kind != "stroke" || n.Type == "group" || (limits[id].boxOnly && !box) || n.VariableBindings["stroke"] != "" || n.VariableBindings["strokeWidth"] != "" {
					return invalidScene()
				}
			}
		}
		if n.ColorStyleID != "" && graph.Styles[n.ColorStyleID].Kind != "color" {
			return invalidScene()
		}
		if n.TextStyleID != "" && (n.Type != "text" || graph.Styles[n.TextStyleID].Kind != "text") {
			return invalidScene()
		}
		if n.GridStyleID != "" && (n.Type != "frame" || graph.Styles[n.GridStyleID].Kind != "grid") {
			return invalidScene()
		}
		for _, fill := range n.Paint.Fills {
			for i, stop := range fill.Stops {
				if i > 0 && stop.Offset < fill.Stops[i-1].Offset {
					return invalidScene()
				}
			}
		}
		if item := n.LayoutItem; item != nil && (item.MinWidth > item.MaxWidth || item.MinHeight > item.MaxHeight) {
			return invalidScene()
		}
		if n.Text != nil {
			units := utf16.Encode([]rune(n.Text.Content))
			end := 0
			boundary := func(i int) bool {
				return i >= 0 && i <= len(units) && !(i > 0 && i < len(units) && units[i-1] >= 0xD800 && units[i-1] <= 0xDBFF && units[i] >= 0xDC00 && units[i] <= 0xDFFF)
			}
			for _, run := range n.Text.Runs {
				if run.Style.Href != nil && !validTextLink(*run.Style.Href) {
					return invalidScene()
				}
				if !boundary(run.Start) || !boundary(run.End) || run.End <= run.Start || run.Start < end {
					return invalidScene()
				}
				end = run.End
			}
		}
	}
	seen := map[string]bool{}
	var visit func(string, string, int) error
	visit = func(id, parent string, depth int) error {
		n, ok := graph.Nodes[id]
		if !ok || seen[id] || n.ParentID != parent || depth > v.maxDepth {
			return invalidScene()
		}
		seen[id] = true
		for _, child := range n.Children {
			if err := visit(child, id, depth+1); err != nil {
				return err
			}
		}
		return nil
	}
	for _, page := range graph.Pages {
		for _, id := range page.Children {
			if err := visit(id, page.ID, 1); err != nil {
				return err
			}
		}
	}
	if len(seen) != len(graph.Nodes) {
		return invalidScene()
	}
	for _, n := range graph.Nodes {
		if n.Connector != nil && !validConnector(&graph, n) {
			return invalidScene()
		}
		if n.Boolean != nil && !validBooleanTree(n.Boolean) {
			return invalidScene()
		}
	}

	if err := validatePrototypeWidgets(graph); err != nil {
		return err
	}
	if err := validatePrototype(graph); err != nil {
		return err
	}
	if err := validateVariables(graph); err != nil {
		return err
	}
	if err := validateComponents(graph); err != nil {
		return err
	}
	anchors := 0
	for _, node := range graph.Nodes {
		if node.Path != nil {
			count, valid := validVectorNetwork(node.Path)
			if !valid {
				return invalidScene()
			}
			anchors += count
		}
	}
	if anchors > 20000 {
		return invalidScene()
	}
	return nil
}

type booleanTree struct {
	Operands []struct {
		ID      string           `json:"id"`
		Boolean *booleanTree     `json:"boolean"`
		Path    *graphVectorPath `json:"path"`
	} `json:"operands"`
}

func validBooleanTree(root *booleanTree) bool {
	count, anchors := 0, 0
	var visit func(*booleanTree, int) bool
	visit = func(tree *booleanTree, depth int) bool {
		if depth > 8 {
			return false
		}
		ids := map[string]bool{}
		for _, p := range tree.Operands {
			count++
			if count > 256 || ids[p.ID] {
				return false
			}
			ids[p.ID] = true
			if p.Path != nil {
				if _, valid := validVectorNetwork(p.Path); !valid {
					return false
				}
				painted := p.Path.hasPaintedFace()
				for _, c := range p.Path.Contours {
					if !c.Closed && !painted {
						return false
					}
				}
			}
			if p.Boolean != nil {
				if !visit(p.Boolean, depth+1) {
					return false
				}
			} else if p.Path != nil {
				for _, c := range p.Path.Contours {
					anchors += len(c.Anchors)
				}
			} else {
				anchors += 4
			}
			if anchors > 2000 {
				return false
			}
		}
		return true
	}
	return visit(root, 1)
}

func pageExists(graph sceneGraph, id string) bool {
	for _, page := range graph.Pages {
		if page.ID == id {
			return true
		}
	}
	return false
}

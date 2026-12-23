package domain

import (
	"net/url"
	"strconv"
	"strings"
	"unicode"
)

type diagramPort struct {
	NodeID string `json:"nodeId"`
	Side   string `json:"side"`
}
type diagramConnector struct {
	Start   *diagramPort `json:"start"`
	End     *diagramPort `json:"end"`
	Routing string       `json:"routing"`
}

func validTextLink(s string) bool {
	if !(strings.HasPrefix(s, "https://") || strings.HasPrefix(s, "http://")) || strings.Contains(s, "\\") ||
		strings.IndexFunc(s, func(r rune) bool { return unicode.IsSpace(r) || unicode.IsControl(r) }) >= 0 {
		return false
	}
	u, err := url.Parse(s)
	if err != nil || u.Hostname() == "" || u.User != nil || !strings.HasPrefix(s, u.Scheme+"://"+u.Host) || strings.HasPrefix(s, u.Scheme+":///") {
		return false
	}
	if _, err := url.PathUnescape(s); err != nil {
		return false
	}
	if port := u.Port(); port != "" {
		if _, err := strconv.ParseUint(port, 10, 16); err != nil {
			return false
		}
	}
	return true
}

// Called after tree validation, so parent walks are bounded by the scene depth limit.
func validConnector(g *sceneGraph, n graphNode) bool {
	c := n.Connector
	if n.Type != "path" || n.Path == nil || len(n.Path.Contours) != 1 || n.Path.Contours[0].Closed || len(n.Path.Regions) > 0 || n.Boolean != nil || len(n.ConnectorShape) > 0 {
		return false
	}
	if c.Start != nil && c.End != nil && c.Start.NodeID == c.End.NodeID {
		return false
	}
	for _, port := range []*diagramPort{c.Start, c.End} {
		if port == nil {
			continue
		}
		target, ok := g.Nodes[port.NodeID]
		if !ok || target.Connector != nil || target.Type == "line" {
			return false
		}
		root := n.ParentID
		for {
			parent, ok := g.Nodes[root]
			if !ok {
				break
			}
			if root == port.NodeID {
				return false
			}
			root = parent.ParentID
		}
		at := target.ParentID
		for {
			parent, ok := g.Nodes[at]
			if !ok {
				break
			}
			at = parent.ParentID
		}
		if at != root {
			return false
		}
	}
	return true
}

// Scoped snapshots keep the last rendered polyline when an endpoint is outside the scope.
func trimConnector(n map[string]any, keep func(string) bool) {
	c, ok := n["connector"].(map[string]any)
	if !ok {
		return
	}
	for _, side := range []string{"start", "end"} {
		if port, ok := c[side].(map[string]any); ok {
			if id, _ := port["nodeId"].(string); !keep(id) {
				delete(c, side)
			}
		}
	}
}

package domain

// borrowedJSON is a request-local view into an immutable JSON input. It avoids
// copying the entire "nodes" object and then copying every node again during
// validation/patch/diff parsing. Never retain these views in caches or responses:
// hash them for validation, marshal patches into a new buffer, and clone the
// small changed fragments when producing a delta.
type borrowedJSON []byte

func (r *borrowedJSON) UnmarshalJSON(raw []byte) error {
	*r = raw
	return nil
}

func (r borrowedJSON) MarshalJSON() ([]byte, error) {
	if r == nil {
		return []byte("null"), nil
	}
	return r, nil
}

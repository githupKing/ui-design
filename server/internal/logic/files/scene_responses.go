package files

import (
	"encoding/json"

	"example.com/design-workbench/server/internal/types"
)

// The generated DTOs describe the unchanged JSON object contract. The hot
// collaboration endpoints already have validated JSON from PostgreSQL; retain
// those bytes instead of allocating a second complete object tree to encode it.
type syncFileResponse struct {
	types.SyncFileResp
	Scene json.RawMessage `json:"scene"`
}

type operationsResponse struct {
	types.ApplyOperationsResp
	Scene json.RawMessage `json:"scene"`
}

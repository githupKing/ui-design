package transport

import (
	"example.com/design-workbench/server/internal/types"
	"github.com/zeromicro/go-zero/rest/pathvar"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestOperationTransport(t *testing.T) {
	req := httptest.NewRequest("POST", "/", strings.NewReader(`{"baseVersion":2,"mutationId":"123","changes":[{"path":["nodes","path_curve","x"],"hadBefore":true,"before":380,"hasAfter":true,"after":410}]}`))
	req.Header.Set("Content-Type", "application/json")
	var input types.ApplyOperationsReq
	req = pathvar.WithVars(req, map[string]string{"fileId": "route-id"})
	if err := ParseOperations(req, &input); err != nil {
		t.Fatal(err)
	}
	if input.FileId != "route-id" || input.Changes[0].Before != float64(380) {
		t.Fatal("operation union or route ID lost")
	}
}

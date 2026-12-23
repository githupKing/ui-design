package transport

import (
	"encoding/json"
	"fmt"
	"github.com/zeromicro/go-zero/rest/httpx"
	"io"
	"mime"
	"net/http"
)

// go-zero's mapping parser rejects scalar values in nested interface{} fields.
// Decode the operation union with encoding/json, then take resource IDs exclusively from the route.
func ParseOperations(r *http.Request, value any) error {
	contentType, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || contentType != "application/json" {
		return fmt.Errorf("expected JSON body")
	}
	decoder := json.NewDecoder(io.LimitReader(r.Body, 6*1024*1024+1))
	decoder.DisallowUnknownFields()
	if err = decoder.Decode(value); err != nil {
		return err
	}
	var extra any
	if err = decoder.Decode(&extra); err != io.EOF {
		return fmt.Errorf("unexpected trailing JSON")
	}
	return httpx.ParsePath(r, value)
}

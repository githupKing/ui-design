package files

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http/httptest"
	"reflect"
	"testing"

	"example.com/design-workbench/server/internal/types"
	"github.com/zeromicro/go-zero/rest/httpx"
)

func TestSceneResponsesPreserveWireContract(t *testing.T) {
	for _, raw := range []json.RawMessage{json.RawMessage(`{}`), json.RawMessage(`{"schemaVersion":3,"pages":[],"nodes":{"text":{"text":{"content":"中文 <>& \\"},"x":1.25}},"styles":{}}`)} {
		var scene map[string]interface{}
		if err := json.Unmarshal(raw, &scene); err != nil {
			t.Fatal(err)
		}
		syncDTO := types.SyncFileResp{Version: 42, Name: "设计稿", Role: "viewer", Changed: len(scene) > 0, Scene: scene, Peers: []types.Presence{{ClientId: "client", UserId: "user", DisplayName: "测试", Selection: []string{}}}}
		opsDTO := types.ApplyOperationsResp{Version: 42, CommittedVersion: 41, Scene: scene}
		for _, test := range []struct{ original, optimized any }{{syncDTO, syncFileResponse{SyncFileResp: syncDTO, Scene: raw}}, {opsDTO, operationsResponse{ApplyOperationsResp: opsDTO, Scene: raw}}} {
			before, after := httptest.NewRecorder(), httptest.NewRecorder()
			httpx.OkJsonCtx(context.Background(), before, test.original)
			httpx.OkJsonCtx(context.Background(), after, test.optimized)
			if before.Code != after.Code || before.Header().Get("Content-Type") != after.Header().Get("Content-Type") {
				t.Fatal("response status or content type changed")
			}
			var want, got any
			if err := json.Unmarshal(before.Body.Bytes(), &want); err != nil {
				t.Fatal(err)
			}
			if err := json.Unmarshal(after.Body.Bytes(), &got); err != nil {
				t.Fatal(err)
			}
			if !reflect.DeepEqual(want, got) {
				t.Fatal("serialized collaboration response changed")
			}
			if bytes.Count(after.Body.Bytes(), []byte(`"scene":`)) != 1 {
				t.Fatal("scene must occur once as an object, not a quoted JSON string")
			}
		}
	}
}

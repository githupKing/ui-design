package sms

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestPreviewIsPrivateAndNeverReturnsCodeToTransport(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "preview")
	sender, e := New(Config{Mode: "preview", PreviewDirectory: dir})
	if e != nil {
		t.Fatal(e)
	}
	message := Message{ChallengeID: "00000000-0000-0000-0000-000000000001", Phone: "19900000001", Purpose: "signin", Code: "012345", ExpiresAt: time.Now().Add(time.Minute)}
	if e = sender.Send(context.Background(), message); e != nil {
		t.Fatal(e)
	}
	file := filepath.Join(dir, message.ChallengeID+".json")
	info, e := os.Stat(file)
	if e != nil || info.Mode().Perm() != 0600 {
		t.Fatal("preview permissions", e)
	}
	info, e = os.Stat(dir)
	if e != nil || info.Mode().Perm() != 0700 {
		t.Fatal("directory permissions", e)
	}
	raw, e := os.ReadFile(file)
	if e != nil {
		t.Fatal(e)
	}
	var saved Message
	if json.Unmarshal(raw, &saved) != nil || saved.Code != message.Code {
		t.Fatal("preview unavailable")
	}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if sender.Send(ctx, message) == nil {
		t.Fatal("cancelled delivery accepted")
	}
	if s, e := New(Config{Mode: "disabled"}); e != nil || s != nil {
		t.Fatal("disabled sends")
	}
	if _, e := New(Config{Mode: "aliyun"}); e == nil {
		t.Fatal("unconfigured live delivery accepted")
	}
}

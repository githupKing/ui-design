package model

import (
	"context"
	"encoding/json"
	"errors"
	"example.com/design-workbench/server/internal/domain"
	"github.com/google/uuid"
	"os"
	"testing"
)

func TestLibraryPublishAndAuthorizationIntegration(t *testing.T) {
	r, users := depthDB(t)
	ctx := context.Background()
	must := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	denied := func(err error) {
		t.Helper()
		if err == nil {
			t.Fatal("unauthorized or invalid library operation accepted")
		}
	}
	f, err := r.CreateFile(ctx, users[0], uuid.New(), "library release test")
	must(err)
	raw, err := os.ReadFile("../../../contracts/sample.component-properties.document.json")
	must(err)
	_, err = r.Save(ctx, SaveInput{OwnerID: users[0], FileID: f.ID, MutationID: uuid.New(), BaseVersion: 1, Scene: raw})
	must(err)
	must(r.AddMember(ctx, users[0], f.ID, users[1].String()+"@depth.integration.test", "viewer"))
	_, err = r.ReadLibrary(ctx, users[1], f.ID, 0)
	var de *domain.Error
	if !errors.As(err, &de) || de.Code != "LIBRARY_NOT_PUBLISHED" {
		t.Fatal("unpublished library returned", err)
	}
	_, err = r.PublishLibrary(ctx, users[1], f.ID, 2, "unauthorized")
	denied(err)
	_, err = r.PublishLibrary(ctx, users[0], f.ID, 1, "stale")
	denied(err)
	published, err := r.PublishLibrary(ctx, users[0], f.ID, 2, "第一版：文字、显隐和图标替换")
	must(err)
	if published.ComponentCount != 3 {
		t.Fatal("incorrect component count")
	}
	same, err := r.PublishLibrary(ctx, users[0], f.ID, 2, published.Notes)
	must(err)
	if !same.PublishedAt.Equal(published.PublishedAt) {
		t.Fatal("retry changed immutable release")
	}
	_, err = r.PublishLibrary(ctx, users[0], f.ID, 2, "different notes")
	denied(err)
	read, err := r.ReadLibrary(ctx, users[1], f.ID, 0)
	must(err)
	if read.Version != 2 || read.Notes != published.Notes {
		t.Fatal("release metadata lost")
	}
	_, err = r.ReadLibrary(ctx, users[2], f.ID, 0)
	denied(err)
	var doc map[string]any
	must(json.Unmarshal(raw, &doc))
	for _, n := range doc["nodes"].(map[string]any) {
		n.(map[string]any)["name"] = "unpublished edit"
	}
	next, err := json.Marshal(doc)
	must(err)
	_, err = r.Save(ctx, SaveInput{OwnerID: users[0], FileID: f.ID, MutationID: uuid.New(), BaseVersion: 2, Scene: next})
	must(err)
	older, err := r.ReadLibrary(ctx, users[1], f.ID, 0)
	must(err)
	if older.Version != 2 || string(older.Scene) != string(read.Scene) {
		t.Fatal("unpublished changes leaked into release")
	}
	latest, err := r.PublishLibrary(ctx, users[0], f.ID, 3, "更新图标名称")
	must(err)
	items, err := r.CheckLibraries(ctx, users[1], []uuid.UUID{f.ID, f.ID, uuid.New()})
	must(err)
	if len(items) != 1 || items[0].Version != latest.Version || len(items[0].Scene) != 0 {
		t.Fatal("release check is not bounded metadata")
	}
	older, err = r.ReadLibrary(ctx, users[1], f.ID, 2)
	must(err)
	if string(older.Scene) != string(read.Scene) {
		t.Fatal("versioned release changed")
	}
	must(r.RemoveMember(ctx, users[0], f.ID, users[1]))
	_, err = r.ReadLibrary(ctx, users[1], f.ID, 0)
	denied(err)
	items, err = r.CheckLibraries(ctx, users[1], []uuid.UUID{f.ID})
	must(err)
	if len(items) != 0 {
		t.Fatal("revoked library metadata leaked")
	}
	must(r.AddMember(ctx, users[0], f.ID, users[1].String()+"@depth.integration.test", "editor"))
	_, err = r.PublishLibrary(ctx, users[1], f.ID, 3, latest.Notes)
	must(err)
}

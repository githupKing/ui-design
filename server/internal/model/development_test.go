package model

import (
	"context"
	"encoding/json"
	"github.com/google/uuid"
	"os"
	"testing"
)

func TestDevelopmentIntegration(t *testing.T) {
	dsn := os.Getenv("DESIGN_TEST_POSTGRES_DSN")
	if dsn == "" {
		t.Skip("set DESIGN_TEST_POSTGRES_DSN")
	}
	db, err := OpenPostgres(dsn, 5, 2)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	r := Workbench{DB: db.DB}
	ctx := context.Background()
	owner, viewer, other := uuid.New(), uuid.New(), uuid.New()
	users := []uuid.UUID{owner, viewer, other}
	must := func(e error) {
		t.Helper()
		if e != nil {
			t.Fatal(e)
		}
	}
	for _, id := range users {
		must(r.CreateUser(ctx, &User{ID: id, Email: id.String() + "@delivery.integration.test", PasswordHash: "test-only", DisplayName: "Delivery test"}))
	}
	file, err := r.CreateFile(ctx, owner, uuid.New(), "Delivery QA")
	must(err)
	defer func() {
		for _, table := range []string{"audit_events", "file_save_requests", "file_assets", "file_shares"} {
			db.DB.Table(table).Where("file_id=?", file.ID).Delete(nil)
		}
		db.DB.Where("id=?", file.ID).Delete(&DesignFile{})
		db.DB.Where("id IN ?", users).Delete(&User{})
	}()
	must(r.AddMember(ctx, owner, file.ID, viewer.String()+"@delivery.integration.test", "viewer"))
	var doc map[string]any
	json.Unmarshal([]byte(`{"schemaVersion":3,"pages":[{"id":"page_main","name":"Page","children":["frame"]}],"styles":{},"nodes":{"frame":{"id":"frame","type":"frame","name":"Screen","parentId":"page_main","children":[],"x":0,"y":0,"width":390,"height":844,"rotation":0,"opacity":1,"visible":true,"locked":false,"paint":{"fill":"#fff","stroke":"#000","strokeWidth":0,"radius":0},"developmentStatus":"ready"}}}`), &doc)
	frame := doc["nodes"].(map[string]any)["frame"].(map[string]any)
	frame["developmentAssignee"] = viewer.String()
	frame["developmentRevision"] = uuid.NewString()
	version := int64(1)
	save := func() {
		raw, _ := json.Marshal(doc)
		_, e := r.Save(ctx, SaveInput{OwnerID: owner, FileID: file.ID, MutationID: uuid.New(), BaseVersion: version, Scene: raw})
		must(e)
		version++
	}
	save()
	rows, v, e := r.Handoffs(ctx, viewer, file.ID)
	must(e)
	if len(rows) != 1 || rows[0].Changed || rows[0].BaselineVersion != 2 || v != 2 {
		t.Fatalf("baseline %+v", rows)
	}
	frame["width"] = 400
	save()
	frame["width"] = 410
	save()
	notes, total, unread, e := r.Notifications(ctx, viewer, 1)
	must(e)
	if total != 3 || unread != 3 {
		t.Fatalf("duplicate or missing notifications %d/%d", total, unread)
	}
	var id uuid.UUID
	for _, n := range notes {
		if n.Kind == "design_changed" {
			id = n.ID
			if n.FromVersion != 2 || n.ToVersion != 4 {
				t.Fatal("wrong diff versions")
			}
		}
	}
	if id == uuid.Nil {
		t.Fatal("missing change notification")
	}
	must(r.ReadNotifications(ctx, other, []uuid.UUID{id}))
	_, _, unread, e = r.Notifications(ctx, viewer, 1)
	must(e)
	if unread != 3 {
		t.Fatal("foreign read allowed")
	}
	must(r.ReadNotifications(ctx, viewer, []uuid.UUID{id}))
	frame["width"] = 420
	save()
	_, total, unread, e = r.Notifications(ctx, viewer, 1)
	must(e)
	if total != 3 || unread != 2 {
		t.Fatal("acknowledged change repeated")
	}
	frame["developmentRevision"] = uuid.NewString()
	save()
	rows, _, e = r.Handoffs(ctx, viewer, file.ID)
	must(e)
	if rows[0].Changed || rows[0].BaselineVersion != version {
		t.Fatal("confirm did not reset baseline")
	}
	frame["developmentAssignee"] = other.String()
	raw, _ := json.Marshal(doc)
	_, e = r.Save(ctx, SaveInput{OwnerID: owner, FileID: file.ID, MutationID: uuid.New(), BaseVersion: version, Scene: raw})
	if e == nil {
		t.Fatal("foreign assignee accepted")
	}
	frame["developmentAssignee"] = viewer.String()
	must(r.RemoveMember(ctx, owner, file.ID, viewer))
	frame["width"] = 430
	save()
	_, total, _, e = r.Notifications(ctx, viewer, 1)
	must(e)
	if total != 0 {
		t.Fatal("revoked file leaked notifications")
	}
	if _, _, e = r.Handoffs(ctx, viewer, file.ID); e == nil {
		t.Fatal("revoked handoff readable")
	}
}

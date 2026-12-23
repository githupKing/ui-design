package model

import (
	"bytes"
	"context"
	"encoding/json"
	"os"
	"testing"
	"time"

	"example.com/design-workbench/server/internal/domain"
	"github.com/google/uuid"
)

func TestDesignRelease(t *testing.T) {
	dsn := os.Getenv("DESIGN_TEST_POSTGRES_DSN")
	if dsn == "" {
		t.Skip("set DESIGN_TEST_POSTGRES_DSN")
	}
	db, err := OpenPostgres(dsn, 4, 1)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	tx := db.DB.Begin()
	defer tx.Rollback()
	r := Workbench{DB: tx}
	ctx := context.Background()
	ok := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	owner := uuid.New()
	ok(r.CreateUser(ctx, &User{ID: owner, Email: owner.String() + "@release.test", DisplayName: "Release", PasswordHash: "test-only"}))
	f, err := r.CreateFile(ctx, owner, uuid.New(), "交付前")
	ok(err)
	makeLink := func(spec ReleaseSpec) (uuid.UUID, []byte) {
		_, hash, err := domain.NewShareToken()
		ok(err)
		s, err := r.CreateDesignLink(ctx, owner, f.ID, hash, time.Now().Add(time.Hour), spec)
		ok(err)
		return s.ID, hash
	}
	asset := FileAsset{ID: uuid.New(), FileID: f.ID, UploadObjectKey: "pending/test/" + uuid.NewString(), ObjectKey: "ready/test/" + uuid.NewString(), ContentType: "image/png", ExpectedSize: 1, ExpectedSHA256: make([]byte, 32), State: "pending"}
	ok(r.InitAsset(ctx, owner, &asset))
	size, pixel := int64(1), 1
	asset.ActualSize = &size
	asset.ActualSHA256 = asset.ExpectedSHA256
	asset.Width = &pixel
	asset.Height = &pixel
	asset, err = r.ReadyAsset(ctx, owner, asset)
	ok(err)
	old := json.RawMessage(`{"nodes":{"img":{"assetId":"` + asset.ID.String() + `"}}}`)
	ok(tx.Model(&DesignFile{}).Where("id=?", f.ID).Updates(map[string]any{"current_version": 12, "scene": old}).Error)
	live, liveHash := makeLink(ReleaseSpec{})
	id, hash := makeLink(ReleaseSpec{Version: 12, Note: "确认版"})
	f.CurrentVersion = 12
	ok(ensureVersion(tx, f, owner))
	ok(tx.Model(&DesignFile{}).Where("id=?", f.ID).Updates(map[string]any{"current_version": 13, "name": "未发布", "scene": f.Scene}).Error)
	other, key := makeLink(ReleaseSpec{Version: 12})
	ok(tx.Where("file_id=?", f.ID).Delete(&FileVersion{}).Error)
	links, err := r.Shares(ctx, owner, f.ID)
	ok(err)
	if len(links) != 3 || links[1].ReleaseVersion != 12 || links[1].Note != "确认版" {
		t.Fatalf("link history mismatch, %d rows", len(links))
	}
	for _, rules := range []ReleaseSpec{{DisableCopy: true}, {DisableDownload: true, Version: 13}, {DisableDownload: true, DisableCopy: true}} {
		id, key := makeLink(rules)
		_, access, e := r.ShareManifest(ctx, id, key)
		ok(e)
		if access.DisableCopy != rules.DisableCopy || access.DisableDownload != rules.DisableDownload {
			t.Fatal("per-link settings lost")
		}
		_, read, e := r.ShareDocument(ctx, id, key)
		ok(e)
		if read.DisableCopy != rules.DisableCopy || read.DisableDownload != rules.DisableDownload {
			t.Fatal("document permissions differ")
		}
		ok(r.DB.Exec("UPDATE file_shares SET disable_copy=NOT disable_copy WHERE id=?", id).Error)
		if _, err := r.SharedFile(ctx, id, key); err == nil {
			t.Fatal("modified permissions must invalidate restricted credentials")
		}
		ok(r.RevokeShare(ctx, owner, f.ID, id))
	}
	// Put a ready asset outside the released board. A valid asset ID must not
	// grant access, even when the caller is allowed to download scoped slices.
	source, err := os.ReadFile("../../../contracts/sample.document.json")
	ok(err)
	var design map[string]any
	ok(json.Unmarshal(source, &design))
	nodes := design["nodes"].(map[string]any)
	frame := nodes["frame_login"].(map[string]any)
	frame["children"] = []string{"title_main"}
	image := nodes["rect_button"].(map[string]any)
	image["type"] = "image"
	image["parentId"] = "page_main"
	image["assetId"] = asset.ID.String()
	design["pages"].([]any)[0].(map[string]any)["children"] = []string{"frame_login", "rect_button"}
	source, err = json.Marshal(design)
	ok(err)
	ok(tx.Model(&DesignFile{}).Where("id=?", f.ID).Update("scene", json.RawMessage(source)).Error)
	validator, err := domain.NewSceneValidator(5<<20, 10000, 32)
	ok(err)
	scoped, scopedKey := makeLink(ReleaseSpec{Version: 13, RootID: "frame_login", Validator: validator, DisableCopy: true})
	data, err := r.SharedFile(ctx, scoped, scopedKey)
	ok(err)
	if bytes.Contains(data.Scene, []byte(asset.ID.String())) || bytes.Contains(data.Scene, []byte("rect_button")) {
		t.Fatal("private layer in scoped scene")
	}
	if _, err := r.SharedAsset(ctx, scoped, f.ID, asset.ID, scopedKey); err == nil {
		t.Fatal("private asset outside scoped board")
	}
	ok(tx.Model(&DesignFile{}).Where("id=?", f.ID).Update("scene", f.Scene).Error)
	for _, link := range []struct {
		id  uuid.UUID
		key []byte
	}{{id, hash}, {other, key}} {
		meta, info, err := r.ShareManifest(ctx, link.id, link.key)
		ok(err)
		if !info.Fixed || info.ExpiresAt.IsZero() || (link.id == id && info.Note != "确认版") || meta.CurrentVersion != 12 || meta.Name != "交付前" || len(meta.Scene) != 0 {
			t.Fatal("manifest must be frozen and lightweight")
		}
		got, err := r.SharedFile(ctx, link.id, link.key)
		ok(err)
		if got.CurrentVersion != 12 || got.Name != meta.Name {
			t.Fatal("document changed")
		}
		_, err = r.SharedAsset(ctx, link.id, f.ID, asset.ID, link.key)
		ok(err)
	}
	current, info, err := r.ShareManifest(ctx, live, liveHash)
	ok(err)
	if info.Fixed || info.Note != "" || current.CurrentVersion != 13 || current.Name != "未发布" {
		t.Fatal("live link stopped following")
	}
	if _, err = r.SharedAsset(ctx, live, f.ID, asset.ID, liveHash); err == nil {
		t.Fatal("deleted reference in live link")
	}
	if _, err = r.SharedFile(ctx, id, liveHash); err == nil {
		t.Fatal("mixed credentials")
	}
	if _, err = r.CreateDesignLink(ctx, owner, f.ID, hash, time.Now().Add(time.Hour), ReleaseSpec{Version: 12}); err == nil {
		t.Fatal("missing version fell through to live")
	}
	if _, err = r.CreateDesignLink(ctx, owner, f.ID, hash, time.Now().Add(time.Hour), ReleaseSpec{Version: 13, RootID: "bad", Validator: &domain.SceneValidator{}}); err == nil {
		t.Fatal("invalid scope fell through to file")
	}
	ok(r.RevokeShare(ctx, owner, f.ID, id))
	if _, err = r.SharedAsset(ctx, id, f.ID, asset.ID, hash); err == nil {
		t.Fatal("revoked asset")
	}
	ok(tx.Exec("DELETE FROM file_share_releases WHERE share_id=?", other).Error)
	if _, err = r.SharedFile(ctx, other, key); err == nil {
		t.Fatal("lost release must never expose the live file")
	}
}

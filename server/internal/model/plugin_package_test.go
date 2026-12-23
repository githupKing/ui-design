package model

import (
	"context"
	"encoding/json"
	"github.com/google/uuid"
	"strings"
	"testing"
)

func TestPluginSourceSizeAndPackage(t *testing.T) {
	const prefix = "// jiezhou-package:v1\n"
	large := strings.Repeat("a", 129*1024)
	if !validPluginSource("code") || validPluginSource(large) || validPluginSource(prefix+"{}") || validPluginSource(prefix+large) {
		t.Fatal("invalid legacy or malformed package handling")
	}
	pkg := prefix + `{"target":"mastergo","api":"1.0.0","name":"QA","main":"mg.closePlugin()","ui":"` + large + `","origins":[]}`
	if !validPluginSource(pkg) || validPluginSource(pkg+strings.Repeat(" ", 1024*1024)) {
		t.Fatal("package size handling")
	}
}

func TestPluginPackageIntegration(t *testing.T) {
	r, users := depthDB(t)
	ctx := context.Background()
	user := users[0]
	id := uuid.New()
	t.Cleanup(func() { r.DB.Where("id = ?", id).Delete(&DesignPlugin{}) })
	source := "// jiezhou-package:v1\n" + `{"target":"mastergo","api":"1.0.0","name":"QA","main":"mg.showUI(__html__)","ui":"` + strings.Repeat("x", 150000) + `","origins":["https://api.example.com"]}`
	version := PluginVersion{Source: source, Permissions: json.RawMessage(`["selection.read","document.read"]`)}
	plugin, err := r.PublishPlugin(ctx, user, DesignPlugin{ID: id, Name: "QA package", Scope: "private"}, 0, version, false)
	if err != nil {
		t.Fatal(err)
	}
	_, stored, err := r.Plugin(ctx, user, plugin.ID, 1)
	if err != nil || stored.Source != source || stored.ContentHash == "" {
		t.Fatalf("package round trip failed: %v", err)
	}
	if err = r.InstallPlugin(ctx, user, id, 1, stored.ContentHash); err != nil {
		t.Fatal(err)
	}
	if _, _, err = r.Plugin(ctx, users[1], id, 1); err == nil {
		t.Fatal("private package disclosed")
	}
	version.Source = strings.Replace(source, "api.example.com", "preview.example.com", 1)
	if _, err = r.PublishPlugin(ctx, user, plugin, 1, version, false); err != nil {
		t.Fatal(err)
	}
	if err = r.InstallPlugin(ctx, user, id, 2, stored.ContentHash); err == nil {
		t.Fatal("stale hash accepted after network permission change")
	}
	if err = r.UninstallPlugin(ctx, user, id); err != nil {
		t.Fatal(err)
	}
}

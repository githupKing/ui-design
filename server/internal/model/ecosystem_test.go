package model

import (
	"context"
	"encoding/json"
	"github.com/google/uuid"
	"testing"
)

func TestEcosystemPermissionsIntegration(t *testing.T) {
	r, u := depthDB(t)
	ctx := context.Background()
	must := func(e error) {
		t.Helper()
		if e != nil {
			t.Fatal(e)
		}
	}
	denied := func(e error) {
		t.Helper()
		if e == nil {
			t.Fatal("unauthorized operation accepted")
		}
	}
	org, e := r.CreateOrganization(ctx, u[0], uuid.New(), "Plugin QA")
	must(e)
	t.Cleanup(func() {
		r.DB.Where("owner_id IN ?", u).Delete(&DesignPlugin{})
		r.DB.Where("id=?", org.ID).Delete(&Organization{})
	})
	must(r.UpdateOrgMember(ctx, u[0], org.ID, u[1].String()+"@depth.integration.test", "member", "active", nil))
	p := DesignPlugin{ID: uuid.New(), Name: "QA plugin", Scope: "private"}
	v := PluginVersion{Source: "await jiezhou.result(1)", Permissions: json.RawMessage(`["selection.read"]`)}
	p, e = r.PublishPlugin(ctx, u[0], p, 0, v, false)
	must(e)
	_, _, e = r.Plugin(ctx, u[1], p.ID, 0)
	denied(e)
	p.Scope = "public"
	_, e = r.PublishPlugin(ctx, u[0], p, 1, v, false)
	denied(e)
	p.Scope = "organization"
	p.OrganizationID = &org.ID
	p, e = r.PublishPlugin(ctx, u[0], p, 1, v, false)
	must(e)
	_, version, e := r.Plugin(ctx, u[1], p.ID, 0)
	must(e)
	denied(r.InstallPlugin(ctx, u[1], p.ID, 2, "wrong"))
	must(r.InstallPlugin(ctx, u[1], p.ID, 2, version.ContentHash))
	p.Scope = "public"
	p, e = r.PublishPlugin(ctx, u[0], p, 2, v, true)
	must(e)
	admin := uuid.New()
	_, _, e = r.Plugin(ctx, u[2], p.ID, 3)
	denied(e)
	_, e = r.AdminReviewPlugin(ctx, admin, p.ID, 2, "approve", "")
	denied(e)
	_, submitted, e := r.AdminPlugin(ctx, p.ID)
	must(e)
	if submitted.Version != 3 {
		t.Fatal("reviewed wrong version")
	}
	_, e = r.AdminReviewPlugin(ctx, admin, p.ID, 3, "approve", "ok")
	must(e)
	_, _, e = r.Plugin(ctx, u[2], p.ID, 1)
	denied(e)
	denied(r.InstallPlugin(ctx, u[2], p.ID, 2, version.ContentHash))
	history, e := r.PluginVersions(ctx, u[2], p.ID)
	must(e)
	if len(history) != 1 || history[0].Version != 3 {
		t.Fatal("private versions leaked")
	}
	installed, total, e := r.Plugins(ctx, u[1], false, true, "QA", 1)
	must(e)
	if total != 1 || installed[0].InstalledVersion != 2 || installed[0].CurrentVersion != 3 {
		t.Fatal("plugin silently upgraded or missing metadata", installed)
	}
	_, _, e = r.Plugin(ctx, u[2], p.ID, 3)
	must(e)
	must(r.InstallPlugin(ctx, u[2], p.ID, 3, submitted.ContentHash))
	_, e = r.PublishPlugin(ctx, u[2], p, 3, v, true)
	denied(e)
	v.Permissions = json.RawMessage(`["network"]`)
	_, e = r.PublishPlugin(ctx, u[0], p, 3, v, true)
	denied(e)
	v.Permissions = json.RawMessage(`[]`)
	v.Source = "await jiezhou.result(4)"
	p, e = r.PublishPlugin(ctx, u[0], p, 3, v, true)
	must(e)
	_, e = r.AdminReviewPlugin(ctx, admin, p.ID, 4, "reject", "请补充权限说明")
	must(e)
	_, _, e = r.Plugin(ctx, u[2], p.ID, 4)
	denied(e)
	v.Source = "await jiezhou.result(5)"
	p, e = r.PublishPlugin(ctx, u[0], p, 4, v, true)
	must(e)
	_, newest, e := r.AdminPlugin(ctx, p.ID)
	must(e)
	_, e = r.AdminReviewPlugin(ctx, admin, p.ID, 5, "approve", "")
	must(e)
	_, _, e = r.Plugin(ctx, u[2], p.ID, 4)
	denied(e)
	must(r.InstallPlugin(ctx, u[2], p.ID, 5, newest.ContentHash))
	history, e = r.PluginVersions(ctx, u[2], p.ID)
	must(e)
	if len(history) != 2 || history[0].Version != 5 || history[1].Version != 3 {
		t.Fatal("wrong release visibility after plugin update")
	}
	denied(r.WithdrawPluginVersion(ctx, u[1], p.ID, 3))
	must(r.WithdrawPluginVersion(ctx, u[0], p.ID, 3))
	_, _, e = r.Plugin(ctx, u[2], p.ID, 3)
	denied(e)
	denied(r.InstallPlugin(ctx, u[2], p.ID, 3, submitted.ContentHash))
	_, _, e = r.Plugin(ctx, u[2], p.ID, 5)
	must(e)
	p.Scope = "private"
	p, e = r.PublishPlugin(ctx, u[0], p, 5, v, false)
	must(e)
	_, _, e = r.Plugin(ctx, u[1], p.ID, 2)
	denied(e)
	must(r.UninstallPlugin(ctx, u[1], p.ID))
	denied(r.UninstallPlugin(ctx, uuid.New(), p.ID))
	file, e := r.CreateFile(ctx, u[0], uuid.New(), "Community QA")
	must(e)
	resource := CommunityResource{ID: uuid.New(), FileID: file.ID, Title: "QA resource", Description: "A resource", License: "CC-BY-4.0", Tags: json.RawMessage(`["qa"]`), Published: false}
	resource, e = r.PublishCommunity(ctx, u[0], resource, 1, false)
	must(e)
	_, e = r.CommunityResource(ctx, u[1], resource.ID)
	denied(e)
	resource.Published = true
	_, e = r.PublishCommunity(ctx, u[0], resource, 1, false)
	denied(e)
	resource, e = r.PublishCommunity(ctx, u[0], resource, 1, true)
	must(e)
	if resource.Published || resource.SubmissionID == nil {
		t.Fatal("unreviewed publication")
	}
	_, e = r.CommunityResource(ctx, u[1], resource.ID)
	denied(e)
	pending, count, e := r.AdminCommunity(ctx, "pending", 1, 24)
	must(e)
	if count != 1 || pending[0].Author == "" || len(pending[0].Scene) > 0 {
		t.Fatal("invalid review list")
	}
	old := *resource.SubmissionID
	_, e = r.AdminReviewCommunity(ctx, admin, resource.ID, old, "reject", "缺少说明")
	must(e)
	_, e = r.CommunityResource(ctx, u[1], resource.ID)
	denied(e)
	resource.Description = "Revised"
	resource.Published = true
	resource, e = r.PublishCommunity(ctx, u[0], resource, 1, true)
	must(e)
	_, e = r.AdminReviewCommunity(ctx, admin, resource.ID, old, "approve", "")
	denied(e)
	_, e = r.AdminReviewCommunity(ctx, admin, resource.ID, *resource.SubmissionID, "approve", "ok")
	must(e)
	found, n, e := r.Community(ctx, u[1], false, "qa", 1)
	must(e)
	if n != 1 || len(found[0].Scene) != 0 || found[0].Author == "" {
		t.Fatal("catalog leaks scene or loses author")
	}
	published, e := r.CommunityResource(ctx, u[1], resource.ID)
	must(e)
	if len(published.Scene) == 0 || published.Author == "" {
		t.Fatal("missing snapshot")
	}
	_, e = r.File(ctx, u[1], file.ID)
	denied(e)
	denied(r.WithdrawCommunity(ctx, u[1], resource.ID))
	resource.Published = true
	resource.Title = "新版本"
	resource, e = r.PublishCommunity(ctx, u[0], resource, 1, true)
	must(e)
	_, e = r.CommunityResource(ctx, u[1], resource.ID)
	denied(e)
	_, e = r.AdminReviewCommunity(ctx, admin, resource.ID, *resource.SubmissionID, "approve", "")
	must(e)
	published, e = r.CommunityResource(ctx, u[1], resource.ID)
	must(e)
	if published.Title != resource.Title || published.Author == "" {
		t.Fatal("update/author lost")
	}
	must(r.WithdrawCommunity(ctx, u[0], resource.ID))
	_, e = r.CommunityResource(ctx, u[1], resource.ID)
	denied(e)
	resource.Published = true
	resource, e = r.PublishCommunity(ctx, u[0], resource, 1, true)
	must(e)
	_, e = r.AdminReviewCommunity(ctx, admin, resource.ID, *resource.SubmissionID, "approve", "")
	must(e)
	must(r.Delete(ctx, u[0], file.ID))
	_, e = r.CommunityResource(ctx, u[1], resource.ID)
	denied(e)
}
func TestCommunitySanitizationPreservesUserKeys(t *testing.T) {
	raw := json.RawMessage(`{"nodes":{"library":{"id":"library","library":{"fileId":"secret"},"name":"library","developmentAssignee":"private"}},"styles":{"library":{"name":"library","library":{}}},"variables":{"items":{"library":{"name":"library","values":{"library":"content"},"library":{}}},"collections":{"library":{"name":"library","library":{}}}}}`)
	result, e := sanitizeCommunityScene(raw)
	if e != nil {
		t.Fatal(e)
	}
	var doc map[string]any
	if e = json.Unmarshal(result, &doc); e != nil {
		t.Fatal(e)
	}
	node := doc["nodes"].(map[string]any)["library"].(map[string]any)
	if node["name"] != "library" || node["library"] != nil || node["developmentAssignee"] != nil {
		t.Fatal("private metadata not removed or user key lost")
	}
	item := doc["variables"].(map[string]any)["items"].(map[string]any)["library"].(map[string]any)
	if item["values"].(map[string]any)["library"] != "content" {
		t.Fatal("variable value removed")
	}
}

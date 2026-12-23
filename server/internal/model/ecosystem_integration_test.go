package model

import (
	"context"
	"encoding/json"
	"example.com/design-workbench/server/internal/domain"
	"github.com/google/uuid"
	"os"
	"testing"
	"time"
)

func TestOrgLibraryAndWebhookIntegration(t *testing.T) {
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
	org, e := r.CreateOrganization(ctx, u[0], uuid.New(), "Library QA")
	must(e)
	team := Team{ID: uuid.New(), OwnerID: u[0], CreatedBy: u[0], ClientRequestID: uuid.New(), Name: "Library Team", CreateRequestName: "Library Team"}
	must(r.DB.Create(&team).Error)
	t.Cleanup(func() {
		r.DB.Model(&DesignFile{}).Where("team_id=?", team.ID).Update("team_id", nil)
		r.DB.Where("id=?", team.ID).Delete(&Team{})
		r.DB.Where("id=?", org.ID).Delete(&Organization{})
	})
	must(r.SetTeamOrganization(ctx, u[0], team.ID, &org.ID))
	must(r.UpdateOrgMember(ctx, u[0], org.ID, u[1].String()+"@depth.integration.test", "member", "active", nil))
	file, e := r.CreateFile(ctx, u[0], uuid.New(), "Org library", team.ID)
	must(e)
	raw, e := os.ReadFile("../../../contracts/sample.component-properties.document.json")
	must(e)
	var doc map[string]any
	must(json.Unmarshal(raw, &doc))
	nodes := doc["nodes"].(map[string]any)
	// A private, unrelated layer must never appear in the organization's resource snapshot.
	var template map[string]any
	for _, v := range nodes {
		n := v.(map[string]any)
		if n["type"] == "frame" {
			b, _ := json.Marshal(n)
			must(json.Unmarshal(b, &template))
			break
		}
	}
	page := doc["pages"].([]any)[0].(map[string]any)
	template["id"] = "private_node"
	template["parentId"] = page["id"]
	template["children"] = []any{}
	template["name"] = "PRIVATE QA CONTENT"
	delete(template, "component")
	delete(template, "componentProperties")
	delete(template, "componentVariant")
	delete(template, "instance")
	delete(template, "interactions")
	nodes["private_node"] = template
	page["children"] = append(page["children"].([]any), "private_node")
	raw, e = json.Marshal(doc)
	must(e)
	_, e = r.Save(ctx, SaveInput{OwnerID: u[0], FileID: file.ID, MutationID: uuid.New(), BaseVersion: 1, Scene: raw})
	must(e)
	_, e = r.PublishLibrary(ctx, u[0], file.ID, 2, "Published components")
	must(e)
	_, e = r.ReadLibrary(ctx, u[1], file.ID, 0)
	denied(e)
	must(r.SetLibraryAudience(ctx, u[0], file.ID, true))
	release, e := r.ReadLibrary(ctx, u[1], file.ID, 0)
	must(e)
	validator, e := domain.NewSceneValidator(5242880, 10000, 32)
	must(e)
	must(validator.ValidateStructure(release.Scene))
	var filtered map[string]any
	must(json.Unmarshal(release.Scene, &filtered))
	if filtered["nodes"].(map[string]any)["private_node"] != nil {
		t.Fatal("private layer leaked")
	}
	_, e = r.File(ctx, u[1], file.ID)
	denied(e)
	_, e = r.ReadLibrary(ctx, u[2], file.ID, 0)
	denied(e)
	catalog, e := r.LibraryCatalog(ctx, u[1])
	must(e)
	if len(catalog) != 1 {
		t.Fatal("missing catalog")
	}
	must(r.SetTeamOrganization(ctx, u[0], team.ID, &org.ID))
	_, e = r.ReadLibrary(ctx, u[1], file.ID, 0)
	must(e)
	must(r.UpdateOrgMember(ctx, u[0], org.ID, u[1].String()+"@depth.integration.test", "member", "suspended", nil))
	_, e = r.ReadLibrary(ctx, u[1], file.ID, 0)
	denied(e)
	must(r.SetTeamOrganization(ctx, u[0], team.ID, nil))
	_, e = r.ReadLibrary(ctx, u[1], file.ID, 0)
	denied(e)
	hook := OrganizationWebhook{ID: uuid.New(), OrganizationID: org.ID, Name: "QA Hook", URL: "https://example.test/hook", Events: json.RawMessage(`["organization"]`), Enabled: true, SecretCipher: []byte("test-cipher")}
	denied(r.SaveWebhook(ctx, u[1], hook))
	must(r.SaveWebhook(ctx, u[0], hook))
	must(r.RenameOrganization(ctx, u[0], org.ID, "Event one"))
	delivery, claimed, e := r.ClaimWebhook(ctx)
	must(e)
	if claimed.ID != hook.ID {
		t.Fatal("wrong hook")
	}
	_, _, e = r.ClaimWebhook(ctx)
	denied(e)
	stale := delivery
	token := uuid.New()
	stale.LeaseToken = &token
	must(r.FinishWebhook(ctx, stale, 200))
	var check WebhookDelivery
	must(r.DB.First(&check, "id=?", delivery.ID).Error)
	if check.Status != "pending" {
		t.Fatal("stale result accepted")
	}
	must(r.FinishWebhook(ctx, delivery, 503))
	must(r.DB.First(&check, "id=?", delivery.ID).Error)
	if check.Attempts != 1 || check.Status != "pending" || !check.NextAt.After(time.Now()) {
		t.Fatal("backoff lost")
	}
	must(r.DB.Model(&check).Updates(map[string]any{"next_at": time.Now().Add(-time.Second), "attempts": 7}).Error)
	delivery, _, e = r.ClaimWebhook(ctx)
	must(e)
	must(r.FinishWebhook(ctx, delivery, 503))
	must(r.RetryWebhook(ctx, u[0], org.ID, delivery.ID))
	delivery, _, e = r.ClaimWebhook(ctx)
	must(e)
	must(r.FinishWebhook(ctx, delivery, 204))
	denied(r.RetryWebhook(ctx, u[0], org.ID, delivery.ID))
	must(r.RenameOrganization(ctx, u[0], org.ID, "Event two"))
	hook.Enabled = false
	must(r.SaveWebhook(ctx, u[0], hook))
	_, _, e = r.ClaimWebhook(ctx)
	denied(e)
	history, e := r.WebhookDeliveries(ctx, u[0], org.ID, hook.ID)
	must(e)
	if len(history) != 2 {
		t.Fatal("event history incomplete")
	}
	_, e = r.WebhookDeliveries(ctx, u[2], org.ID, hook.ID)
	denied(e)
}

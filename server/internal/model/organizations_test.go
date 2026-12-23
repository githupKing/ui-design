package model

import (
	"context"
	"errors"
	"example.com/design-workbench/server/internal/domain"
	"example.com/design-workbench/server/internal/sso"
	"github.com/google/uuid"
	"testing"
	"time"
)

func TestOrganizationAndSSOIntegration(t *testing.T) {
	r, users := depthDB(t)
	ctx := context.Background()
	owner, admin, outsider := users[0], users[1], users[2]
	must := func(e error) {
		t.Helper()
		if e != nil {
			t.Fatal(e)
		}
	}
	denied := func(e error) {
		t.Helper()
		if e == nil {
			t.Fatal("unauthorized or replayed operation accepted")
		}
	}
	unavailable := func(e error, code string) {
		t.Helper()
		var apiError *domain.Error
		if !errors.As(e, &apiError) || apiError.Status != 404 || apiError.Code != code {
			t.Fatalf("expected %s, got %v", code, e)
		}
	}
	org, e := r.CreateOrganization(ctx, owner, uuid.New(), "Enterprise acceptance")
	must(e)
	external := []uuid.UUID{}
	t.Cleanup(func() {
		r.DB.Where("sso_provider_id IN (SELECT id FROM sso_providers WHERE organization_id=?)", org.ID).Delete(&AuthSession{})
		r.DB.Where("id=?", org.ID).Delete(&Organization{})
		r.DB.Where("id IN ?", external).Delete(&User{})
	})
	again, e := r.CreateOrganization(ctx, owner, org.ClientRequestID, org.Name)
	must(e)
	if again.ID != org.ID {
		t.Fatal("organization create not idempotent")
	}
	denied(r.RenameOrganization(ctx, outsider, org.ID, "Intrusion"))
	must(r.UpdateOrgMember(ctx, owner, org.ID, admin.String()+"@depth.integration.test", "admin", "active", nil))
	must(r.RenameOrganization(ctx, admin, org.ID, "Renamed"))
	denied(r.UpdateOrgMember(ctx, admin, org.ID, outsider.String()+"@depth.integration.test", "admin", "active", nil))
	d1, d2 := uuid.New(), uuid.New()
	must(r.SaveDepartment(ctx, owner, org.ID, d1, nil, "Design"))
	must(r.SaveDepartment(ctx, owner, org.ID, d2, &d1, "UI"))
	denied(r.SaveDepartment(ctx, owner, org.ID, d1, &d2, "Cycle"))
	denied(r.DeleteDepartment(ctx, owner, org.ID, d1))
	must(r.UpdateOrgMember(ctx, owner, org.ID, outsider.String()+"@depth.integration.test", "member", "active", &d2))
	denied(r.SaveDepartment(ctx, outsider, org.ID, uuid.New(), nil, "Unauthorized"))
	other, e := r.CreateOrganization(ctx, owner, uuid.New(), "Other")
	must(e)
	t.Cleanup(func() { r.DB.Where("id=?", other.ID).Delete(&Organization{}) })
	foreign := uuid.New()
	must(r.SaveDepartment(ctx, owner, other.ID, foreign, nil, "Other department"))
	denied(r.UpdateOrgMember(ctx, owner, org.ID, outsider.String()+"@depth.integration.test", "member", "active", &foreign))
	client, e := sso.New("https://design.example.test", "test-only-secret-at-least-32-characters", "")
	must(e)
	cipher, e := client.Seal(sso.Config{Name: "Test OIDC", Kind: "oidc", ClientID: "qa"})
	must(e)
	provider := SSOProvider{ID: uuid.New(), OrganizationID: org.ID, Name: "OIDC", Kind: "oidc", Enabled: true, AllowJIT: true, ConfigCipher: cipher}
	denied(r.SaveSSOProvider(ctx, admin, provider))
	must(r.SaveSSOProvider(ctx, owner, provider))
	provider, e = r.SSOProvider(ctx, provider.ID)
	must(e)
	makeFlow := func() (SSOFlow, string) {
		proof := sso.Random()
		f := SSOFlow{ID: uuid.New(), ProviderID: provider.ID, Revision: provider.Revision, StateHash: SSOStateHash(sso.Random()), ProofHash: sso.Challenge(proof), Nonce: sso.Random(), Verifier: sso.Random(), ExpiresAt: time.Now().Add(time.Minute)}
		must(r.CreateSSOFlow(ctx, f))
		return f, proof
	}
	f, proof := makeFlow()
	identity := sso.Identity{Subject: "immutable-subject", Name: "QA identity", AssertionID: "assertion-1", AssertionExpires: time.Now().Add(time.Hour)}
	ticket, e := r.CompleteSSO(ctx, f, identity)
	must(e)
	_, e = r.CompleteSSO(ctx, f, identity)
	denied(e)
	_, _, _, e = r.ExchangeSSO(ctx, ticket, sso.Random())
	denied(e)
	user, session, _, e := r.ExchangeSSO(ctx, ticket, proof)
	must(e)
	external = append(external, user.ID)
	if user.ID == owner || user.ID == admin || user.ID == outsider {
		t.Fatal("SSO subject linked existing account")
	}
	must(r.CheckSession(ctx, user.ID.String(), session.ID.String()))
	_, _, _, e = r.ExchangeSSO(ctx, ticket, proof)
	denied(e)
	f, _ = makeFlow()
	_, e = r.CompleteSSO(ctx, f, identity)
	denied(e)
	identity.AssertionID = "assertion-2"
	ticket, e = r.CompleteSSO(ctx, f, identity)
	must(e)
	_ = ticket
	must(r.UpdateOrgMember(ctx, owner, org.ID, user.Email, "member", "suspended", nil))
	denied(r.CheckSession(ctx, user.ID.String(), session.ID.String()))
	f, _ = makeFlow()
	identity.AssertionID = "assertion-3"
	_, e = r.CompleteSSO(ctx, f, identity)
	denied(e)
	must(r.UpdateOrgMember(ctx, owner, org.ID, user.Email, "member", "active", nil))
	f, proof = makeFlow()
	identity.AssertionID = "assertion-4"
	ticket, e = r.CompleteSSO(ctx, f, identity)
	must(e)
	_, session, _, e = r.ExchangeSSO(ctx, ticket, proof)
	must(e)
	provider.Enabled = false
	must(r.SaveSSOProvider(ctx, owner, provider))
	denied(r.CheckSession(ctx, user.ID.String(), session.ID.String()))
	_, e = r.SSOProvider(ctx, provider.ID)
	unavailable(e, "SSO_LOGIN_UNAVAILABLE")
	// An unknown ID and a disabled provider return the same login-specific error.
	_, e = r.SSOProvider(ctx, uuid.New())
	unavailable(e, "SSO_LOGIN_UNAVAILABLE")
	unavailable(r.CreateSSOFlow(ctx, SSOFlow{ID: uuid.New(), ProviderID: provider.ID, Revision: provider.Revision}), "SSO_LOGIN_UNAVAILABLE")
	// A second administrator's stale form must not overwrite the disabled config.
	provider.Enabled = true
	denied(r.SaveSSOProvider(ctx, owner, provider))
	_, e = r.SSOMetadataProvider(ctx, provider.ID)
	unavailable(e, "SSO_METADATA_UNAVAILABLE") // OIDC does not expose SAML metadata.
	_, e = r.SSOMetadataProvider(ctx, uuid.New())
	unavailable(e, "SSO_METADATA_UNAVAILABLE")
	draft := SSOProvider{ID: uuid.New(), OrganizationID: org.ID, Name: "SAML draft", Kind: "saml", ConfigCipher: cipher}
	must(r.SaveSSOProvider(ctx, owner, draft))
	_, e = r.SSOProvider(ctx, draft.ID)
	unavailable(e, "SSO_LOGIN_UNAVAILABLE") // A draft cannot start authentication.
	metadataDraft, e := r.SSOMetadataProvider(ctx, draft.ID)
	must(e)
	if metadataDraft.Enabled || metadataDraft.Revision != 1 {
		t.Fatal("bootstrap metadata unexpectedly enabled the provider")
	}
	audits, total, e := r.OrgAudit(ctx, admin, org.ID, 1)
	must(e)
	if total < 10 || len(audits) == 0 {
		t.Fatal("organization actions not audited")
	}
	_, _, e = r.OrgAudit(ctx, outsider, org.ID, 1)
	denied(e)
}

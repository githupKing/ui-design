package model

import (
	"context"
	"encoding/json"
	"example.com/design-workbench/server/internal/domain"
	"example.com/design-workbench/server/internal/payments"
	"github.com/google/uuid"
	"sync"
	"testing"
	"time"
)

func TestTeamsBillingIntegration(t *testing.T) {
	r, ids := depthDB(t)
	ctx := context.Background()
	owner, editor, viewer := ids[0], ids[1], ids[2]
	t.Cleanup(func() {
		r.DB.Where("user_id IN ?", ids).Delete(&PaymentOrder{})
		r.DB.Model(&DesignFile{}).Where("owner_id IN ?", ids).Update("team_id", nil)
		r.DB.Where("owner_id IN ?", ids).Delete(&Team{})
	})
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
	_, e := r.CreateTeam(ctx, owner, uuid.New(), "Unpaid")
	denied(e)
	key := uuid.New()
	order, e := r.CreateOrder(ctx, owner, key, "personal", "2026000000000001", "2088000000000001")
	must(e)
	if order.Amount != 9900 {
		t.Fatal(order)
	}
	retry, e := r.CreateOrder(ctx, owner, key, "personal", order.AppID, order.SellerID)
	must(e)
	if retry.ID != order.ID {
		t.Fatal("idempotency failed")
	}
	_, e = r.CreateOrder(ctx, owner, key, "company", order.AppID, order.SellerID)
	denied(e)
	_, e = r.CreateOrder(ctx, owner, uuid.New(), "company", order.AppID, order.SellerID)
	denied(e)
	paid := payments.Result{OrderID: payments.TradeID(order.ID.String()), TradeNo: uuid.NewString(), AppID: order.AppID, SellerID: order.SellerID, Status: "TRADE_SUCCESS", Amount: 9900}
	bad := paid
	bad.Amount = 1
	denied(r.ApplyPayment(ctx, bad))
	bad = paid
	bad.AppID = "wrong"
	denied(r.ApplyPayment(ctx, bad))
	bad = paid
	bad.SellerID = "wrong"
	denied(r.ApplyPayment(ctx, bad))
	var wg sync.WaitGroup
	errs := make(chan error, 12)
	for i := 0; i < 12; i++ {
		wg.Add(1)
		go func() { defer wg.Done(); errs <- r.ApplyPayment(ctx, paid) }()
	}
	wg.Wait()
	close(errs)
	for e := range errs {
		must(e)
	}
	state, e := r.Billing(ctx, owner)
	must(e)
	if !state.Active || state.TeamLimit != 3 || time.Until(state.Subscription.ExpiresAt) > 367*24*time.Hour {
		t.Fatal("duplicate callback extended subscription", state)
	}
	firstExpiry := state.Subscription.ExpiresAt
	_, e = r.Order(ctx, editor, order.ID)
	denied(e)
	var mu sync.Mutex
	created := []Team{}
	for i := 0; i < 10; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			team, e := r.CreateTeam(ctx, owner, uuid.New(), "Team")
			if e == nil {
				mu.Lock()
				created = append(created, team)
				mu.Unlock()
			}
		}()
	}
	wg.Wait()
	if len(created) != 3 {
		t.Fatalf("quota race: %d teams", len(created))
	}
	team := created[0]
	again, e := r.CreateTeam(ctx, owner, team.ClientRequestID, team.CreateRequestName)
	must(e)
	if again.ID != team.ID {
		t.Fatal("team retry duplicated")
	}
	must(r.UpdateTeamMember(ctx, owner, team.ID, editor.String()+"@depth.integration.test", "editor"))
	must(r.UpdateTeamMember(ctx, owner, team.ID, viewer.String()+"@depth.integration.test", "viewer"))
	denied(r.UpdateTeamMember(ctx, viewer, team.ID, editor.String()+"@depth.integration.test", "viewer"))
	memberState, e := r.Billing(ctx, editor)
	must(e)
	if memberState.OwnedTeams != 0 {
		t.Fatal("joining consumed quota")
	}
	file, e := r.CreateFile(ctx, editor, uuid.New(), "Team canvas", team.ID)
	must(e)
	if file.OwnerID != owner || file.Role != "editor" || file.TeamID == nil || file.CreatedBy == nil || *file.CreatedBy != editor {
		t.Fatal("team ownership incorrect", file)
	}
	_, e = r.CreateFile(ctx, viewer, uuid.New(), "Denied", team.ID)
	denied(e)
	list, total, e := r.Files(ctx, viewer, 1, 20, FileFilter{TeamID: team.ID.String()})
	must(e)
	if total != 1 || list[0].Role != "viewer" {
		t.Fatal("team file listing", list, total)
	}
	for i, role := range []string{"owner", "editor", "viewer"} {
		polled, members, syncErr := r.SyncFile(ctx, ids[i], file.ID, 1)
		must(syncErr)
		if polled.Role != role || len(polled.Scene) != 0 || len(members) != 3 {
			t.Fatal("team sync permissions or metadata projection incorrect")
		}
	}
	validator, e := domain.NewSceneValidator(5<<20, 10000, 32)
	must(e)

	var changes []domain.SceneChange
	must(json.Unmarshal([]byte(`[{"path":["schemaVersion"],"hadBefore":true,"before":1,"hasAfter":true,"after":3},{"path":["slices"],"hadBefore":false,"before":null,"hasAfter":true,"after":{"slice_icon":{"id":"slice_icon","pageId":"page_main","name":"点赞","x":0,"y":0,"width":16,"height":16,"exportSettings":[{"scale":2,"suffix":"@2x","format":"PNG"}]}}}]`), &changes))
	input := OperationsInput{UserID: viewer, FileID: file.ID, MutationID: uuid.New(), BaseVersion: 1, Changes: changes}
	_, _, e = r.ApplyOperations(ctx, input, validator)
	denied(e)
	input.UserID = editor
	_, _, e = r.ApplyOperations(ctx, input, validator)
	must(e)
	view, e := r.File(ctx, viewer, file.ID)
	must(e)
	must(validator.ValidateStructure(view.Scene))
	if !json.Valid(view.Scene) {
		t.Fatal("export settings not serialized")
	}
	must(r.DB.Model(&AccountSubscription{}).Where("user_id = ?", owner).Update("expires_at", time.Now().Add(-time.Hour)).Error)
	_, e = r.CreateTeam(ctx, owner, uuid.New(), "Expired")
	denied(e)
	afterExpiry, e := r.CreateFile(ctx, editor, uuid.New(), "Collaboration survives expiration", team.ID)
	must(e)
	_, e = r.File(ctx, viewer, afterExpiry.ID)
	must(e)
	comment := CommentInput{ID: uuid.New(), ThreadID: uuid.New(), Content: "Review slice", Mentions: []uuid.UUID{viewer}, PageID: "page_main", X: 0, Y: 0}
	must(r.AddComment(ctx, editor, file.ID, comment))
	_, total, _, e = r.Notifications(ctx, viewer, 1)
	must(e)
	if total != 1 {
		t.Fatal("team mention missing")
	}
	must(r.UpdateTeamMember(ctx, owner, team.ID, editor.String()+"@depth.integration.test", "viewer"))
	polled, _, e := r.SyncFile(ctx, editor, file.ID, 2)
	must(e)
	if polled.Role != "viewer" || len(polled.Scene) != 0 {
		t.Fatal("team sync did not apply downgrade")
	}
	input.MutationID = uuid.New()
	input.BaseVersion = 2
	input.Changes = nil
	_, _, e = r.ApplyOperations(ctx, input, validator)
	denied(e)
	must(r.RemoveTeamMember(ctx, owner, team.ID, editor))
	_, _, e = r.SyncFile(ctx, editor, file.ID, 2)
	denied(e)
	_, e = r.File(ctx, editor, file.ID)
	denied(e)
	_, total, e = r.Files(ctx, editor, 1, 20, FileFilter{TeamID: team.ID.String()})
	must(e)
	if total != 0 {
		t.Fatal("removed creator retains file access")
	}
	_, e = r.Versions(ctx, editor, file.ID)
	denied(e)
	must(r.RemoveTeamMember(ctx, owner, team.ID, viewer))
	_, total, _, e = r.Notifications(ctx, viewer, 1)
	must(e)
	if total != 0 {
		t.Fatal("removed member retains notification access")
	}
	denied(r.DeleteTeam(ctx, owner, team.ID))
	must(r.MoveFileTeam(ctx, owner, file.ID, nil))
	must(r.MoveFileTeam(ctx, owner, afterExpiry.ID, nil))
	must(r.DeleteTeam(ctx, owner, team.ID))
	// Restore the original paid period to test upgrade and renewal without a clock dependency.
	must(r.DB.Model(&AccountSubscription{}).Where("user_id = ?", owner).Update("expires_at", firstExpiry).Error)
	upgraded, e := r.CreateOrder(ctx, owner, uuid.New(), "company", order.AppID, order.SellerID)
	must(e)
	if upgraded.Amount != 59900 {
		t.Fatal("company price")
	}
	next := paid
	next.OrderID = payments.TradeID(upgraded.ID.String())
	next.TradeNo = uuid.NewString()
	next.Amount = 59900
	must(r.ApplyPayment(ctx, next))
	state, e = r.Billing(ctx, owner)
	must(e)
	if state.TeamLimit != 10 || state.Subscription.Plan != "company" || !state.Subscription.ExpiresAt.Equal(firstExpiry.AddDate(1, 0, 0)) {
		t.Fatal("upgrade did not extend exactly one year", state)
	}
	_, e = r.CreateOrder(ctx, owner, uuid.New(), "personal", order.AppID, order.SellerID)
	denied(e)
	for i := 0; i < 8; i++ {
		_, e = r.CreateTeam(ctx, owner, uuid.New(), "Company team")
		must(e)
	}
	_, e = r.CreateTeam(ctx, owner, uuid.New(), "Over company limit")
	denied(e)
	oldExpiry := state.Subscription.ExpiresAt
	paid.Status = "TRADE_FINISHED"
	must(r.ApplyPayment(ctx, paid))
	state, e = r.Billing(ctx, owner)
	must(e)
	if !state.Subscription.ExpiresAt.Equal(oldExpiry) {
		t.Fatal("replay extended entitlement")
	}

	// An expired order can be reconciled as absent and then receive a late
	// verified payment. A subsequent company purchase must not become a cheap
	// company renewal or lose its existing entitlement.
	late, e := r.CreateOrder(ctx, editor, uuid.New(), "personal", order.AppID, order.SellerID)
	must(e)
	must(r.DB.Model(&PaymentOrder{}).Where("id = ?", late.ID).Update("expires_at", time.Now().Add(-2*time.Minute)).Error)
	must(r.CloseMissingOrder(ctx, editor, late.ID))
	company, e := r.CreateOrder(ctx, editor, uuid.New(), "company", order.AppID, order.SellerID)
	must(e)
	companyPaid := payments.Result{OrderID: payments.TradeID(company.ID.String()), TradeNo: uuid.NewString(), AppID: company.AppID, SellerID: company.SellerID, Status: "TRADE_SUCCESS", Amount: 59900}
	must(r.ApplyPayment(ctx, companyPaid))
	beforeLate, e := r.Billing(ctx, editor)
	must(e)
	latePaid := payments.Result{OrderID: payments.TradeID(late.ID.String()), TradeNo: uuid.NewString(), AppID: late.AppID, SellerID: late.SellerID, Status: "TRADE_SUCCESS", Amount: 9900}
	must(r.ApplyPayment(ctx, latePaid))
	must(r.ApplyPayment(ctx, latePaid))
	afterLate, e := r.Billing(ctx, editor)
	must(e)
	if afterLate.Subscription.Plan != "company" || !afterLate.Subscription.ExpiresAt.Equal(beforeLate.Subscription.ExpiresAt) {
		t.Fatal("late personal payment changed company entitlement")
	}
	review, e := r.Order(ctx, editor, late.ID)
	must(e)
	if review.Status != "review" || review.PaidAt == nil || review.TradeNo == nil || *review.TradeNo != latePaid.TradeNo {
		t.Fatal("late payment lost its reconciliation record", review)
	}
	must(r.DB.Model(&AccountSubscription{}).Where("user_id = ?", editor).Update("expires_at", time.Now().Add(-time.Hour)).Error)
	must(r.ApplyPayment(ctx, latePaid))
	afterReplay, e := r.Billing(ctx, editor)
	must(e)
	if afterReplay.Active {
		t.Fatal("review payment retry unexpectedly granted entitlement")
	}
}

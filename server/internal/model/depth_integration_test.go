package model

import (
	"context"
	"github.com/google/uuid"
	"os"
	"testing"
	"time"
)

func depthDB(t *testing.T) (*Workbench, []uuid.UUID) {
	t.Helper()
	dsn := os.Getenv("DESIGN_TEST_POSTGRES_DSN")
	if dsn == "" {
		t.Skip("set DESIGN_TEST_POSTGRES_DSN")
	}
	db, err := OpenPostgres(dsn, 5, 2)
	if err != nil {
		t.Fatal(err)
	}
	r := &Workbench{DB: db.DB}
	ids := []uuid.UUID{uuid.New(), uuid.New(), uuid.New()}
	for _, id := range ids {
		if err = r.CreateUser(context.Background(), &User{ID: id, Email: id.String() + "@depth.integration.test", PasswordHash: "test-only", DisplayName: "Depth test"}); err != nil {
			t.Fatal(err)
		}
	}
	t.Cleanup(func() {
		var files []uuid.UUID
		db.DB.Model(&DesignFile{}).Where("owner_id IN ?", ids).Pluck("id", &files)
		for _, table := range []string{"audit_events", "file_save_requests", "file_assets", "file_shares"} {
			if err := db.DB.Table(table).Where("file_id IN ?", files).Delete(nil).Error; err != nil {
				t.Error(err)
			}
		}
		db.DB.Where("owner_id IN ?", ids).Delete(&DesignFile{})
		db.DB.Where("actor_user_id IN ?", ids).Delete(&AuditEvent{})
		db.DB.Where("id IN ?", ids).Delete(&User{})
		db.Close()
	})
	return r, ids
}
func TestCommentsIntegration(t *testing.T) {
	r, ids := depthDB(t)
	ctx := context.Background()
	owner, viewer, other := ids[0], ids[1], ids[2]
	must := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	denied := func(err error) {
		t.Helper()
		if err == nil {
			t.Fatal("unauthorized or invalid operation accepted")
		}
	}
	file, err := r.CreateFile(ctx, owner, uuid.New(), "Comments")
	must(err)
	must(r.AddMember(ctx, owner, file.ID, viewer.String()+"@depth.integration.test", "viewer"))
	thread := uuid.New()
	comment := CommentInput{ID: uuid.New(), ThreadID: thread, Content: "Please review", Mentions: []uuid.UUID{viewer}, PageID: "page_main", X: 10, Y: 20}
	must(r.AddComment(ctx, owner, file.ID, comment))
	must(r.AddComment(ctx, owner, file.ID, comment))
	changed := comment
	changed.Content = "different"
	denied(r.AddComment(ctx, owner, file.ID, changed))
	threads, total, err := r.Comments(ctx, viewer, file.ID, false, 1)
	must(err)
	if total != 1 || len(threads[0].Messages) != 1 {
		t.Fatal("replay created duplicate comment")
	}
	_, _, err = r.Comments(ctx, other, file.ID, false, 1)
	denied(err)
	pins, err := r.CommentPins(ctx, viewer, file.ID)
	must(err)
	if len(pins) != 1 || pins[0].Count != 1 || pins[0].ID != thread {
		t.Fatal("missing bounded pin metadata")
	}
	focused, err := r.CommentThread(ctx, viewer, file.ID, thread)
	must(err)
	if len(focused.Messages) != 1 || focused.Messages[0].Content != comment.Content {
		t.Fatal("wrong focused thread")
	}
	_, err = r.CommentThread(ctx, other, file.ID, thread)
	denied(err)
	another, err := r.CreateFile(ctx, owner, uuid.New(), "Separate comments")
	must(err)
	_, err = r.CommentThread(ctx, owner, another.ID, thread)
	denied(err)
	_, err = r.CommentPins(ctx, other, file.ID)
	denied(err)
	notes, total, unread, err := r.Notifications(ctx, viewer, 1)
	must(err)
	if total != 1 || unread != 1 || notes[0].Kind != "mention" {
		t.Fatal("missing mention notification")
	}
	must(r.ReadNotifications(ctx, other, []uuid.UUID{notes[0].ID}))
	_, _, unread, err = r.Notifications(ctx, viewer, 1)
	must(err)
	if unread != 1 {
		t.Fatal("another account marked notification")
	}
	must(r.ReadNotifications(ctx, viewer, []uuid.UUID{notes[0].ID}))
	reply := CommentInput{ID: uuid.New(), ThreadID: thread, Content: "Review complete"}
	must(r.AddComment(ctx, viewer, file.ID, reply))
	_, total, _, err = r.Notifications(ctx, owner, 1)
	must(err)
	if total != 1 {
		t.Fatal("missing reply notification")
	}
	denied(r.ResolveComment(ctx, viewer, file.ID, thread, true))
	denied(r.DeleteComment(ctx, viewer, file.ID, comment.ID))
	must(r.ResolveComment(ctx, owner, file.ID, thread, true))
	pins, err = r.CommentPins(ctx, viewer, file.ID)
	must(err)
	if len(pins) != 0 {
		t.Fatal("resolved thread retains a pin")
	}
	focused, err = r.CommentThread(ctx, viewer, file.ID, thread)
	must(err)
	if !focused.Resolved || len(focused.Messages) != 2 {
		t.Fatal("resolved deep link lost discussion")
	}
	reply.ID = uuid.New()
	denied(r.AddComment(ctx, viewer, file.ID, reply))
	must(r.ResolveComment(ctx, owner, file.ID, thread, false))
	area := CommentInput{ID: uuid.New(), ThreadID: uuid.New(), Content: "Please proofread", PageID: "page_main", X: -23, Y: 82, Proofread: true, AreaWidth: 160, AreaHeight: 78}
	bad := area
	bad.AreaWidth = 0
	denied(r.AddComment(ctx, viewer, file.ID, bad))
	bad.AreaWidth = -2
	denied(r.AddComment(ctx, viewer, file.ID, bad))
	must(r.AddComment(ctx, viewer, file.ID, area))
	must(r.AddComment(ctx, viewer, file.ID, area))
	bad = area
	bad.Proofread = false
	denied(r.AddComment(ctx, viewer, file.ID, bad))
	review, count, err := r.Comments(ctx, owner, file.ID, false, 1, true)
	must(err)
	if count != 1 || len(review) != 1 || !review[0].Proofread || review[0].AreaWidth != 160 || review[0].AreaHeight != 78 {
		t.Fatal("lost review region")
	}
	_, count, err = r.Comments(ctx, owner, file.ID, false, 1, false)
	must(err)
	if count != 1 {
		t.Fatal("reviews and discussions must paginate separately")
	}
	must(r.AddComment(ctx, owner, file.ID, CommentInput{ID: uuid.New(), ThreadID: area.ThreadID, Content: "Fixed"}))
	must(r.ResolveComment(ctx, viewer, file.ID, area.ThreadID, true))
	review, count, err = r.Comments(ctx, viewer, file.ID, true, 1, true)
	must(err)
	if count != 1 || len(review[0].Messages) != 2 {
		t.Fatal("resolved review lost replies")
	}
	must(r.ResolveComment(ctx, viewer, file.ID, area.ThreadID, false))
	must(r.DeleteComment(ctx, owner, file.ID, review[0].Messages[1].ID))
	must(r.DeleteComment(ctx, viewer, file.ID, area.ID))
	reply.Mentions = []uuid.UUID{other}
	denied(r.AddComment(ctx, viewer, file.ID, reply))
	must(r.RemoveMember(ctx, owner, file.ID, viewer))
	_, err = r.CommentPins(ctx, viewer, file.ID)
	denied(err)
	_, err = r.CommentThread(ctx, viewer, file.ID, thread)
	denied(err)
	_, _, err = r.Comments(ctx, viewer, file.ID, false, 1)
	denied(err)
	_, total, unread, err = r.Notifications(ctx, viewer, 1)
	must(err)
	if total != 0 || unread != 0 {
		t.Fatal("revoked member can see notifications")
	}
	denied(r.AddComment(ctx, viewer, file.ID, reply))
	must(r.Delete(ctx, owner, file.ID))
	_, total, _, err = r.Notifications(ctx, owner, 1)
	must(err)
	if total != 0 {
		t.Fatal("trash notification visible")
	}
}
func TestSessionsRecoveryIntegration(t *testing.T) {
	r, ids := depthDB(t)
	ctx := context.Background()
	id := ids[0]
	must := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	denied := func(err error) {
		t.Helper()
		if err == nil {
			t.Fatal("revoked or invalid credential accepted")
		}
	}
	key := "integration-key-at-least-thirty-two-characters"
	session, raw, err := r.NewSession(ctx, id, "test-only")
	must(err)
	must(r.CheckSession(ctx, id.String(), session.ID.String()))
	denied(r.CheckSession(ctx, ids[1].String(), session.ID.String()))
	_, _, next, err := r.RefreshSession(ctx, raw, key)
	must(err)
	_, _, retry, err := r.RefreshSession(ctx, raw, key)
	must(err)
	if next != retry || raw == next {
		t.Fatal("refresh retry changed token")
	}
	_, _, newest, err := r.RefreshSession(ctx, next, key)
	must(err)
	_, _, _, err = r.RefreshSession(ctx, raw, key)
	denied(err)
	must(r.RevokeSession(ctx, id, session.ID))
	denied(r.CheckSession(ctx, id.String(), session.ID.String()))
	_, _, _, err = r.RefreshSession(ctx, newest, key)
	denied(err)
	session, raw, err = r.NewSession(ctx, id, "test-only")
	must(err)
	code, err := r.GenerateRecovery(ctx, id, "test-only")
	must(err)
	code2, err := r.GenerateRecovery(ctx, id, "test-only")
	must(err)
	denied(r.RecoverPassword(ctx, id.String()+"@depth.integration.test", code, "new-password-hash"))
	must(r.RecoverPassword(ctx, id.String()+"@depth.integration.test", code2, "new-password-hash"))
	denied(r.CheckSession(ctx, id.String(), session.ID.String()))
	_, _, _, err = r.RefreshSession(ctx, raw, key)
	denied(err)
	denied(r.RecoverPassword(ctx, id.String()+"@depth.integration.test", code2, "another-hash"))
	_, _, err = r.NewSession(ctx, id, "test-only")
	denied(err)
	session, raw, err = r.NewSession(ctx, id, "new-password-hash")
	must(err)
	code, err = r.GenerateRecovery(ctx, id, "new-password-hash")
	must(err)
	must(r.ChangePassword(ctx, id, "new-password-hash", "changed-again"))
	denied(r.RecoverPassword(ctx, id.String()+"@depth.integration.test", code, "bad"))
	denied(r.CheckSession(ctx, id.String(), session.ID.String()))
	session, raw, err = r.NewSession(ctx, id, "changed-again")
	must(err)
	must(r.DB.Model(&AuthSession{}).Where("id = ?", session.ID).Update("expires_at", time.Now().Add(-time.Hour)).Error)
	_, _, _, err = r.RefreshSession(ctx, raw, key)
	denied(err)
}

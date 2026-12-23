package model

import (
	"context"
	"example.com/design-workbench/server/internal/domain"
	"github.com/google/uuid"
	"golang.org/x/image/font/gofont/goregular"
	"testing"
	"time"
)

func TestTeamFontsIntegration(t *testing.T) {
	r, users := depthDB(t)
	ctx := context.Background()
	teamID := uuid.New()
	team := Team{ID: teamID, OwnerID: users[0], CreatedBy: users[0], ClientRequestID: uuid.New(), Name: "Font acceptance", CreateRequestName: "Font acceptance", CreatedAt: time.Now(), UpdatedAt: time.Now()}
	must := func(e error) {
		t.Helper()
		if e != nil {
			t.Fatal(e)
		}
	}
	must(r.DB.Create(&team).Error)
	t.Cleanup(func() {
		r.DB.Where("team_id = ?", teamID).Delete(&TeamFont{})
		r.DB.Where("id = ?", teamID).Delete(&Team{})
	})
	must(r.DB.Create(&TeamMember{TeamID: teamID, UserID: users[1], Role: "editor", CreatedAt: time.Now()}).Error)
	faces, e := domain.ParseFontFaces(goregular.TTF)
	must(e)
	if _, e = r.SaveTeamFonts(ctx, users[1], teamID, "Go.ttf", faces); e == nil {
		t.Fatal("editor uploaded a team font")
	}
	items, e := r.SaveTeamFonts(ctx, users[0], teamID, "Go.ttf", faces)
	must(e)
	if len(items) != 1 || len(items[0].Data) != 0 || items[0].Size == 0 {
		t.Fatal("font metadata response")
	}
	id := items[0].ID
	again, e := r.SaveTeamFonts(ctx, users[0], teamID, "Go.ttf", faces)
	must(e)
	if again[0].ID != id {
		t.Fatal("font checksum idempotency")
	}
	catalog, e := r.TeamFonts(ctx, users[1], teamID)
	must(e)
	if len(catalog) != 1 || len(catalog[0].Data) != 0 {
		t.Fatal("catalog loads private binary")
	}
	if _, e = r.TeamFonts(ctx, users[2], teamID); e == nil {
		t.Fatal("unrelated user listed fonts")
	}
	if e = r.ArchiveTeamFont(ctx, users[1], teamID, id, true); e == nil {
		t.Fatal("editor archived a font")
	}
	must(r.ArchiveTeamFont(ctx, users[0], teamID, id, true))
	catalog, e = r.TeamFonts(ctx, users[1], teamID)
	must(e)
	if catalog[0].ArchivedAt == nil {
		t.Fatal("font archive missing")
	}
	must(r.ArchiveTeamFont(ctx, users[0], teamID, id, false))
}

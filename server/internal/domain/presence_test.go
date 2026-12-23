package domain

import (
	"testing"
	"time"
)

func TestPresencePushOnlyOnMeaningfulChanges(t *testing.T) {
	hub := NewPresenceHub()
	allowed := map[string]bool{"user": true}
	value := Presence{ClientID: "c1", UserID: "user", DisplayName: "A", PageID: "p1", X: 1, Y: 2, Active: true, Selection: []string{"n1"}}
	if _, changed, err := hub.Update("file", value, allowed); err != nil || !changed {
		t.Fatalf("first presence changed=%v err=%v", changed, err)
	}
	value.X = 30
	value.Y = 40
	if _, changed, err := hub.Update("file", value, allowed); err != nil || changed {
		t.Fatalf("cursor-only change changed=%v err=%v", changed, err)
	}
	value.Selection = []string{"n2"}
	if _, changed, err := hub.Update("file", value, allowed); err != nil || !changed {
		t.Fatalf("selection change changed=%v err=%v", changed, err)
	}
	value.PageID = "p2"
	if _, changed, err := hub.Update("file", value, allowed); err != nil || !changed {
		t.Fatalf("page change changed=%v err=%v", changed, err)
	}
}

func TestViewportPresence(t *testing.T) {
	if !ValidView(0, 0, 0) || !ValidView(-10, 24, .767) || ValidView(0, 0, 201) || ValidView(1e9, 0, 1) || ValidView(0, 0, -1) {
		t.Fatal("viewport limits")
	}
	hub := NewPresenceHub()
	allowed := map[string]bool{"a": true, "b": true}
	a := Presence{UserID: "a", ClientID: "1", PageID: "p", ViewX: 900, ViewY: 820, Zoom: .767}
	hub.Update("file", a, allowed)
	a.ViewX = 250
	if _, changed, _ := hub.Update("file", a, allowed); changed {
		t.Fatal("panning must not wake all long polls")
	}
	peers, _, err := hub.Update("file", Presence{UserID: "b", ClientID: "2"}, allowed)
	if err != nil || len(peers) != 1 || peers[0].ViewX != 250 || peers[0].Zoom != .767 {
		t.Fatalf("missing viewport: %+v %v", peers, err)
	}
}

func TestPresenceCountsUsersAndKeepsIndependentTabLeases(t *testing.T) {
	hub := NewPresenceHub()
	allowed := map[string]bool{"a": true, "b": true, "c": true}
	a := Presence{UserID: "a", ClientID: "1", DisplayName: "same", Active: true, Zoom: 1}
	b := Presence{UserID: "b", ClientID: "1", DisplayName: "same"}
	other := Presence{UserID: "a", ClientID: "2", DisplayName: "same"}
	sync := func(p Presence, want int) []Presence {
		t.Helper()
		got, _, err := hub.Update("file", p, allowed)
		if err != nil || len(got) != want {
			t.Fatalf("for %+v: want %d other accounts, got %+v, %v", p, want, got, err)
		}
		return got
	}
	sync(a, 0)
	sync(other, 0)
	for i := 0; i < 5; i++ {
		hub.Track("file", other)
		if got := sync(b, 1)[0]; got.ClientID != a.ClientID || got.UserID != a.UserID {
			t.Fatalf("lost active cursor: %+v", got)
		}
	}
	sync(a, 1)
	hub.Track("other-file", Presence{UserID: "c", ClientID: "3"})
	sync(b, 1)
	hub.Disconnect("file", "a", "1")
	if got := sync(b, 1)[0]; got.ClientID != other.ClientID {
		t.Fatalf("expected remaining tab: %+v", got)
	}
	hub.prune(time.Now().Add(reconnectGrace + time.Second))
	if len(hub.files["file"]) != 2 {
		t.Fatal("closing a tab affected an unrelated lease")
	}
	sync(other, 1)
	hub.Disconnect("file", "a", "2")
	sync(b, 1) // reconnect grace
	hub.Track("file", other)
	hub.prune(time.Now().Add(reconnectGrace + time.Second))
	sync(b, 1)
	hub.Disconnect("file", "a", "2")
	hub.prune(time.Now().Add(reconnectGrace + time.Second))
	sync(b, 0)
	hub.prune(time.Now().Add(presenceTTL + time.Second))
	if len(hub.files) != 0 {
		t.Fatal("abandoned sessions retained")
	}
}

func TestPresenceNewMembersAndRevocation(t *testing.T) {
	hub := NewPresenceHub()
	old := Presence{UserID: "a", ClientID: "a"}
	hub.Track("f", old)
	hub.Track("f", Presence{UserID: "b", ClientID: "b"})
	hub.Track("f", old) // an already connected socket cannot prune a newer member
	allowed := map[string]bool{"a": true, "b": true}
	if got, _, _ := hub.Update("f", old, allowed); len(got) != 1 {
		t.Fatal("new member lost")
	}
	delete(allowed, "b")
	if got, _, _ := hub.Update("f", old, allowed); len(got) != 0 {
		t.Fatal("revoked member retained")
	}
}

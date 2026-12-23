package realtime

import (
	"encoding/json"
	"testing"

	"example.com/design-workbench/server/internal/domain"
	"example.com/design-workbench/server/internal/svc"
	"github.com/google/uuid"
)

func TestPresenceRelaySkipsPublisherAndSameAccount(t *testing.T) {
	hub := domain.NewPresenceHub()
	ctx := &svc.ServiceContext{Presence: hub}
	file := uuid.NewString()
	connect := func(user, tab string) *client {
		c := &client{fileID: file, userID: user, clientID: tab, send: make(chan any, 4)}
		register(c)
		t.Cleanup(func() { unregister(c, hub) })
		return c
	}
	me, second, other := connect("a", "1"), connect("a", "2"), connect("b", "3")
	event := peer{ClientID: "1", UserID: "a", Active: true, Zoom: 1}
	previous := presencePublisher
	t.Cleanup(func() { SetPresencePublisher(previous) })
	var payload string
	SetPresencePublisher(func(s string) { payload = s })
	broadcastPresence(file, event)
	publishPresence(file, event, false)
	if payload == "" {
		t.Fatal("no bus notification")
	}
	ApplyRemotePresence(ctx, payload)
	if len(me.send) != 0 || len(second.send) != 0 || len(other.send) != 1 {
		t.Fatal("local echo or duplicate relay")
	}
	// Our own delayed notification must not resurrect expired sessions.
	if got, _, _ := hub.Update(file, domain.Presence{UserID: "b", ClientID: "3"}, map[string]bool{"a": true, "b": true}); len(got) != 0 {
		t.Fatal("self relay reinserted into hub")
	}
	for _, origin := range []string{"another-api", ""} {
		raw, err := json.Marshal(busPresence{Origin: origin, File: file, Presence: event})
		if err != nil {
			t.Fatal(err)
		}
		ApplyRemotePresence(ctx, string(raw))
	}
	if len(me.send) != 0 || len(second.send) != 0 || len(other.send) != 3 {
		t.Fatal("remote delivery, including older publishers, should only reach other accounts")
	}
	if got, _, _ := hub.Update(file, domain.Presence{UserID: "b", ClientID: "3"}, map[string]bool{"a": true, "b": true}); len(got) != 1 {
		t.Fatalf("remote count %v", got)
	}
	replacement := connect("a", "1")
	if unregister(me, hub) {
		t.Fatal("old reader evicted replacement")
	}
	if !unregister(replacement, hub) {
		t.Fatal("last socket in tab did not leave")
	}
}

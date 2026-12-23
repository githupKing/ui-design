package domain

import (
	"testing"
	"time"
)

func TestRealtimeHubWakesOnlyTheNamedFileAndCancels(t *testing.T) {
	hub := NewRealtimeHub()
	a, cancelA := hub.Wait("file-a", "client-a")
	b, cancelB := hub.Wait("file-b", "client-b")
	defer cancelA()
	defer cancelB()
	if hub.Count() != 2 {
		t.Fatalf("count=%d", hub.Count())
	}
	hub.Notify("file-a")
	select {
	case <-a:
	case <-time.After(time.Second):
		t.Fatal("file-a waiter was not woken")
	}
	select {
	case <-b:
		t.Fatal("file-b waiter must not be woken")
	case <-time.After(30 * time.Millisecond):
	}
	cancelA()
	if hub.Count() != 1 {
		t.Fatalf("after cancel count=%d", hub.Count())
	}
}

func TestRealtimeHubCancelIsIdempotent(t *testing.T) {
	hub := NewRealtimeHub()
	_, cancel := hub.Wait("file", "client")
	cancel()
	cancel()
	if hub.Count() != 0 {
		t.Fatalf("count=%d", hub.Count())
	}
}

func TestRealtimeHubNotifyExceptSkipsTheCausingClient(t *testing.T) {
	hub := NewRealtimeHub()
	a, cancelA := hub.Wait("file", "client-a")
	b, cancelB := hub.Wait("file", "client-b")
	defer cancelA()
	defer cancelB()
	hub.NotifyExcept("file", "client-a")
	select {
	case <-a:
		t.Fatal("causing client must not be woken")
	case <-time.After(30 * time.Millisecond):
	}
	select {
	case <-b:
	case <-time.After(time.Second):
		t.Fatal("other client was not woken")
	}
}

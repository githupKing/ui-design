package domain

import (
	"testing"
	"time"
)

func TestClientErrorMonitorAlertsOncePerCooldown(t *testing.T) {
	m := NewClientErrorMonitor()
	now := time.Date(2026, 12, 11, 12, 0, 0, 0, time.UTC)
	for i := 0; i < 49; i++ {
		if _, alert := m.Record(now); alert {
			t.Fatal("alerted below threshold")
		}
	}
	if count, alert := m.Record(now); !alert || count != 50 {
		t.Fatalf("expected first alert at 50, count=%d alert=%v", count, alert)
	}
	if _, alert := m.Record(now.Add(time.Minute)); alert {
		t.Fatal("alerted during cooldown")
	}
	later := now.Add(6 * time.Minute)
	for i := 0; i < 49; i++ {
		m.Record(later)
	}
	if _, alert := m.Record(later); !alert {
		t.Fatal("expected alert after cooldown with a fresh threshold")
	}
}

func TestClientErrorMonitorPrunesWindow(t *testing.T) {
	m := NewClientErrorMonitor()
	now := time.Date(2026, 12, 11, 12, 0, 0, 0, time.UTC)
	for i := 0; i < 60; i++ {
		m.Record(now.Add(-10 * time.Minute))
	}
	if count, alert := m.Record(now); alert || count != 1 {
		t.Fatalf("expected pruned window count=1, got %d alert=%v", count, alert)
	}
}

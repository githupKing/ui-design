package domain

import (
	"sync"
	"time"
)

// ClientErrorMonitor emits at most one alert per cooldown when the rolling
// window exceeds the threshold. It intentionally keeps only timestamps.
type ClientErrorMonitor struct {
	mu        sync.Mutex
	times     []time.Time
	lastAlert time.Time
	window    time.Duration
	cooldown  time.Duration
	threshold int
}

func NewClientErrorMonitor() *ClientErrorMonitor {
	return &ClientErrorMonitor{window: 5 * time.Minute, cooldown: 5 * time.Minute, threshold: 50}
}

func (m *ClientErrorMonitor) Record(now time.Time) (int, bool) {
	if m == nil {
		return 0, false
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	cutoff := now.Add(-m.window)
	keep := m.times[:0]
	for _, at := range m.times {
		if at.After(cutoff) {
			keep = append(keep, at)
		}
	}
	m.times = append(keep, now)
	count := len(m.times)
	if count < m.threshold || (!m.lastAlert.IsZero() && now.Sub(m.lastAlert) < m.cooldown) {
		return count, false
	}
	m.lastAlert = now
	return count, true
}

package domain

import "sync"

// RealtimeHub wakes long-poll sync requests when a file's version changes.
// It is process-local: with multiple API instances, each instance must also
// observe the change through its own notification path or fall back to polling.
type RealtimeHub struct {
	mu      sync.Mutex
	waiters map[string]map[chan struct{}]string
}

func NewRealtimeHub() *RealtimeHub {
	return &RealtimeHub{waiters: map[string]map[chan struct{}]string{}}
}

// Wait registers one waiter. A nil channel means the hub is at capacity and the
// caller should return the current snapshot immediately.
func (h *RealtimeHub) Wait(file, client string) (<-chan struct{}, func()) {
	if h == nil {
		return nil, func() {}
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	total := 0
	for _, group := range h.waiters {
		total += len(group)
	}
	if total >= 4096 {
		return nil, func() {}
	}
	ch := make(chan struct{}, 1)
	group := h.waiters[file]
	if group == nil {
		group = map[chan struct{}]string{}
		h.waiters[file] = group
	}
	group[ch] = client
	cancelled := false
	cancel := func() {
		h.mu.Lock()
		defer h.mu.Unlock()
		if cancelled {
			return
		}
		cancelled = true
		delete(group, ch)
		if len(group) == 0 {
			delete(h.waiters, file)
		}
	}
	return ch, cancel
}

// Notify wakes all current waiters for one file without blocking.
func (h *RealtimeHub) Notify(file string) { h.NotifyExcept(file, "") }

// NotifyExcept wakes waiters other than the client whose request caused the change.
func (h *RealtimeHub) NotifyExcept(file, client string) {
	if h == nil {
		return
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	for ch, owner := range h.waiters[file] {
		if client != "" && owner == client {
			continue
		}
		select {
		case ch <- struct{}{}:
		default:
		}
	}
}

// Count exposes the current waiter count for tests and diagnostics.
func (h *RealtimeHub) Count() int {
	h.mu.Lock()
	defer h.mu.Unlock()
	total := 0
	for _, group := range h.waiters {
		total += len(group)
	}
	return total
}

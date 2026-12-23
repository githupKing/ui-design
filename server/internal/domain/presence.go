package domain

import (
	"math"
	"sort"
	"sync"
	"time"
)

type Presence struct {
	ClientID           string
	UserID             string
	DisplayName        string
	PageID             string
	X, Y               float64
	ViewX, ViewY, Zoom float64
	Active             bool
	Selection          []string
}

// A zero zoom is a legacy cursor-only client. The centre is in document units.
func ValidView(x, y, zoom float64) bool {
	return math.Abs(x) <= 1e8 && math.Abs(y) <= 1e8 && (zoom == 0 || (zoom >= .0002 && zoom <= 200))
}

const (
	presenceTTL = 15 * time.Second
	// A dropped WebSocket normally reconnects in 1.5 s. HTTP sync may
	// continue for the same tab (including background tabs every 2.5 s).
	reconnectGrace = 4 * time.Second
)

type presenceEntry struct {
	value               Presence
	expires, interacted time.Time
	leaving             bool
}
type PresenceHub struct {
	mu    sync.Mutex
	files map[string]map[string]presenceEntry
}

func NewPresenceHub() *PresenceHub { return &PresenceHub{files: map[string]map[string]presenceEntry{}} }

func presenceKey(user, client string) string { return user + ":" + client }

// Disconnect shortens just this tab's lease. Any new sync cancels the leave
// without a timer that might accidentally remove a replacement connection.
func (h *PresenceHub) Disconnect(file, user, client string) {
	h.mu.Lock()
	defer h.mu.Unlock()
	entries := h.files[file]
	key := presenceKey(user, client)
	if entry, ok := entries[key]; ok {
		entry.leaving = true
		if deadline := time.Now().Add(reconnectGrace); deadline.Before(entry.expires) {
			entry.expires = deadline
		}
		entries[key] = entry
	}
}

// Pick one cursor per account. Idle heartbeats must not steal the viewport
// from an active tab, and map iteration order must never select the leader.
func (e presenceEntry) preferredTo(other presenceEntry) bool {
	if e.leaving != other.leaving {
		return !e.leaving
	}
	if e.value.Active != other.value.Active {
		return e.value.Active
	}
	if (e.value.Zoom > 0) != (other.value.Zoom > 0) {
		return e.value.Zoom > 0
	}
	if !e.interacted.Equal(other.interacted) {
		return e.interacted.After(other.interacted)
	}
	return e.value.ClientID < other.value.ClientID
}

func (h *PresenceHub) prune(now time.Time) {
	for id, entries := range h.files {
		for key, entry := range entries {
			if !entry.expires.After(now) {
				delete(entries, key)
			}
		}
		if len(entries) == 0 {
			delete(h.files, id)
		}
	}
}

// Caller holds h.mu. Keep separate leases even when the UI shows one person.
func (h *PresenceHub) put(file string, value Presence, now time.Time) (bool, error) {
	entries := h.files[file]
	if entries == nil {
		if len(h.files) >= 4096 {
			return false, &Error{Status: 429, Code: "PRESENCE_LIMIT", Message: "在线会话过多，请稍后重试"}
		}
		entries = map[string]presenceEntry{}
		h.files[file] = entries
	}
	key := presenceKey(value.UserID, value.ClientID)
	previous, exists := entries[key]
	if !exists && len(entries) >= 64 {
		return false, &Error{Status: 429, Code: "PRESENCE_LIMIT", Message: "该文件同时在线会话已达 64 个"}
	}
	old := previous.value
	changed := !exists || old.PageID != value.PageID || old.Active != value.Active || old.DisplayName != value.DisplayName || !sameSelection(old.Selection, value.Selection)
	interacted := previous.interacted
	if changed || old.X != value.X || old.Y != value.Y || old.ViewX != value.ViewX || old.ViewY != value.ViewY || old.Zoom != value.Zoom {
		interacted = now
	}
	value.Selection = append([]string{}, value.Selection...)
	entries[key] = presenceEntry{value: value, expires: now.Add(presenceTTL), interacted: interacted}
	return changed, nil
}

// Track records an authenticated WebSocket or internal bus event. A socket's
// membership list is fixed at connection time, so only fresh HTTP snapshots
// may prune members. Do not construct a complete roster on every mouse move.
func (h *PresenceHub) Track(file string, value Presence) bool {
	h.mu.Lock()
	defer h.mu.Unlock()
	now := time.Now()
	if len(h.files) >= 4096 || len(h.files[file]) >= 64 {
		h.prune(now)
	}
	_, err := h.put(file, value, now)
	return err == nil
}

func (h *PresenceHub) Update(file string, value Presence, allowed map[string]bool) ([]Presence, bool, error) {
	h.mu.Lock()
	defer h.mu.Unlock()
	now := time.Now()
	h.prune(now)
	for key, entry := range h.files[file] {
		if !allowed[entry.value.UserID] {
			delete(h.files[file], key)
		}
	}
	changed, err := h.put(file, value, now)
	if err != nil {
		return nil, false, err
	}
	byUser := make(map[string]presenceEntry)
	for _, entry := range h.files[file] {
		id := entry.value.UserID
		if id == value.UserID {
			continue
		}
		if previous, ok := byUser[id]; !ok || entry.preferredTo(previous) {
			byUser[id] = entry
		}
	}
	result := make([]Presence, 0, len(byUser))
	for _, entry := range byUser {
		result = append(result, entry.value)
	}
	sort.Slice(result, func(i, j int) bool { return result[i].UserID < result[j].UserID })
	return result, changed, nil
}

func sameSelection(a, b []string) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if a[i] != b[i] {
			return false
		}
	}
	return true
}

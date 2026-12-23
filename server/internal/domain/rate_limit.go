package domain

import (
	"sync"
	"time"
)

type limitEntry struct {
	count int
	until time.Time
}
type RateLimiter struct {
	mu      sync.Mutex
	entries map[string]limitEntry
}

func NewRateLimiter() *RateLimiter { return &RateLimiter{entries: map[string]limitEntry{}} }
func (r *RateLimiter) Allow(key string, limit int, window time.Duration) bool {
	r.mu.Lock()
	defer r.mu.Unlock()
	now := time.Now()
	entry := r.entries[key]
	if !now.Before(entry.until) {
		entry = limitEntry{until: now.Add(window)}
	}
	if len(r.entries) > 10000 {
		for k, e := range r.entries {
			if !now.Before(e.until) {
				delete(r.entries, k)
			}
		}
		if len(r.entries) > 10000 {
			return false
		}
	}
	if entry.count >= limit {
		return false
	}
	entry.count++
	r.entries[key] = entry
	return true
}

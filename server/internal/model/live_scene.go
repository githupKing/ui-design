package model

import (
	"bytes"
	"context"
	"encoding/json"
	"sort"
	"sync"

	"example.com/design-workbench/server/internal/domain"
	"github.com/google/uuid"
	"gorm.io/gorm"
)

const liveSceneBudget = 128 << 20

type sceneTransition struct {
	from, to int64
	encoded  []byte
	size     int
}
type liveScene struct {
	version int64
	scene   *domain.ValidatedScene
	history []sceneTransition
	size    int
	tick    uint64
}
type fileGate struct {
	turn  chan struct{}
	users int
}
type liveScenes struct {
	mu    sync.Mutex
	items map[uuid.UUID]*liveScene
	gates map[uuid.UUID]*fileGate
	bytes int
	tick  uint64
}

func (r *Workbench) live() *liveScenes {
	r.liveOnce.Do(func() { r.liveCache = &liveScenes{items: map[uuid.UUID]*liveScene{}, gates: map[uuid.UUID]*fileGate{}} })
	return r.liveCache
}
func (c *liveScenes) get(id uuid.UUID, version int64) *domain.ValidatedScene {
	c.mu.Lock()
	defer c.mu.Unlock()
	e := c.items[id]
	if e == nil || e.version != version {
		return nil
	}
	c.tick++
	e.tick = c.tick
	return e.scene
}

// Queue same-file edits before taking a database connection. PostgreSQL's row
// lock remains the cross-process authority; the gate prevents a hot file from
// occupying the entire connection pool with lock waiters.
func (c *liveScenes) enter(ctx context.Context, id uuid.UUID) (func(), error) {
	c.mu.Lock()
	g := c.gates[id]
	if g == nil {
		g = &fileGate{turn: make(chan struct{}, 1)}
		g.turn <- struct{}{}
		c.gates[id] = g
	}
	g.users++
	c.mu.Unlock()
	leave := func() {
		c.mu.Lock()
		g.users--
		if g.users == 0 {
			delete(c.gates, id)
		}
		c.mu.Unlock()
	}
	select {
	case <-ctx.Done():
		leave()
		return nil, ctx.Err()
	case <-g.turn:
		return func() { g.turn <- struct{}{}; leave() }, nil
	}
}

func (c *liveScenes) put(id uuid.UUID, version int64, scene *domain.ValidatedScene, previous int64, changes []domain.SceneChange) {
	if scene == nil {
		return
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	old := c.items[id]
	if old != nil && old.version > version {
		return
	}
	history := []sceneTransition{}
	if old != nil && old.version == previous {
		history = append(history, old.history...)
	}
	raw, err := json.Marshal(changes)
	if previous+1 == version && changes != nil && err == nil && len(changes) <= 512 && len(raw) <= 256<<10 {
		// Owned encoded bytes keep the byte budget independent of map allocation overhead.
		history = append(history, sceneTransition{previous, version, raw, len(raw)})
	} else if previous != version {
		history = nil
	}
	if len(history) > 50 {
		history = history[len(history)-50:]
	}
	size := scene.Size()
	for _, h := range history {
		size += h.size
	}
	if old != nil {
		c.bytes -= old.size
	}
	c.tick++
	c.items[id] = &liveScene{version, scene, history, size, c.tick}
	c.bytes += size
	for c.bytes > liveSceneBudget {
		var victim uuid.UUID
		var tick uint64 = ^uint64(0)
		for key, e := range c.items {
			if e.tick < tick {
				tick = e.tick
				victim = key
			}
		}
		c.bytes -= c.items[victim].size
		delete(c.items, victim)
	}
}

func (c *liveScenes) delta(id uuid.UUID, from, to int64) ([]domain.SceneChange, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	e := c.items[id]
	if e == nil || to > e.version || from >= to {
		return nil, false
	}
	merged := map[string]domain.SceneChange{}
	cursor := from
	for _, h := range e.history {
		if h.to <= from {
			continue
		}
		if h.from != cursor || h.to > to {
			break
		}
		var decoded []domain.SceneChange
		if json.Unmarshal(h.encoded, &decoded) != nil {
			return nil, false
		}
		for _, change := range decoded {
			keyBytes, _ := json.Marshal(change.Path)
			key := string(keyBytes)
			if old, ok := merged[key]; ok {
				change.HadBefore = old.HadBefore
				change.Before = old.Before
			}
			merged[key] = change
		}
		cursor = h.to
		if cursor == to {
			break
		}
	}
	if cursor != to || len(merged) > 512 {
		return nil, false
	}
	keys := make([]string, 0, len(merged))
	for key := range merged {
		keys = append(keys, key)
	}
	sort.Strings(keys)
	changes := make([]domain.SceneChange, 0, len(keys))
	for _, key := range keys {
		change := merged[key]
		before, _ := json.Marshal(change.Before)
		after, _ := json.Marshal(change.After)
		if change.HadBefore != change.HasAfter || !bytes.Equal(before, after) {
			changes = append(changes, change)
		}
	}
	raw, err := json.Marshal(changes)
	if err != nil || len(raw) > 256<<10 {
		return nil, false
	}
	var owned []domain.SceneChange
	if json.Unmarshal(raw, &owned) != nil {
		return nil, false
	}
	return owned, true
}

// Read the exact authorized version. A concurrent later commit cannot change an
// immutable history snapshot; current-row fallback also checks the version.
func (r *Workbench) sceneBytes(db *gorm.DB, file DesignFile) (json.RawMessage, error) {
	if cached := r.live().get(file.ID, file.CurrentVersion); cached != nil {
		return cached.Bytes(), nil
	}
	var current DesignFile
	err := db.Select("scene").Where("id=? AND current_version=?", file.ID, file.CurrentVersion).First(&current).Error
	if err == nil {
		return current.Scene, nil
	}
	if err != gorm.ErrRecordNotFound {
		return nil, err
	}
	var row FileVersion
	if err = db.Select("scene").Where("file_id=? AND version=?", file.ID, file.CurrentVersion).First(&row).Error; err != nil {
		return nil, err
	}
	return row.Scene, nil
}

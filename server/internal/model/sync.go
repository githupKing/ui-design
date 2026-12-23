package model

import (
	"context"
	"errors"
	"strconv"

	"example.com/design-workbench/server/internal/domain"
	"github.com/google/uuid"
	"github.com/zeromicro/go-zero/core/syncx"
	"gorm.io/gorm"
)

type FileSyncState struct {
	File        DesignFile
	Members     []Member
	Delta       bool
	BaseVersion int64
	Changes     []domain.SceneChange
}

func (r *Workbench) SyncState(ctx context.Context, user, fileID uuid.UUID, knownVersion int64, preferDelta bool) (FileSyncState, error) {
	file, err := accessibleFileMetadata(r.DB.WithContext(ctx), user, fileID, false, false)
	state := FileSyncState{File: file, Changes: []domain.SceneChange{}}
	if err != nil {
		return state, err
	}
	state.Members, err = r.membersForFile(ctx, user, file)
	if err != nil {
		return state, err
	}
	if file.CurrentVersion != knownVersion && (!preferDelta || knownVersion < 1 || knownVersion > file.CurrentVersion) {
		state.File.Scene, err = r.sceneBytes(r.DB.WithContext(ctx), file)
		if err != nil {
			return state, err
		}
	}

	return r.snapshotDelta(ctx, state, knownVersion, preferDelta)
}

// OperationsState keeps the original idempotent commit path. Delta generation
// happens after commit; a missing snapshot or read failure returns the full result.
func (r *Workbench) OperationsState(ctx context.Context, input OperationsInput, validator *domain.SceneValidator, preferDelta bool) (FileSyncState, int64, error) {
	file, committed, err := r.ApplyOperations(ctx, input, validator)
	state := FileSyncState{File: file, Changes: []domain.SceneChange{}}
	if err != nil {
		return state, committed, err
	}
	if !preferDelta || input.BaseVersion < 1 || input.BaseVersion >= file.CurrentVersion || len(file.Scene) < 8192 {
		return state, committed, nil
	}
	delta, deltaErr := r.snapshotDelta(ctx, state, input.BaseVersion, preferDelta)
	if deltaErr == nil {
		state = delta
	}
	return state, committed, nil
}

func (r *Workbench) snapshotDelta(ctx context.Context, state FileSyncState, knownVersion int64, preferDelta bool) (FileSyncState, error) {
	file := state.File
	if !preferDelta || knownVersion < 1 || knownVersion >= file.CurrentVersion || len(file.Scene) > 0 && len(file.Scene) < 8192 {
		return state, nil
	}
	if changes, ok := r.live().delta(file.ID, knownVersion, file.CurrentVersion); ok {
		var count int64
		if err := r.DB.WithContext(ctx).Model(&FileVersion{}).Where("file_id=? AND version=?", file.ID, knownVersion).Count(&count).Error; err != nil {
			return state, err
		}
		if count > 0 {
			state.Delta = true
			state.BaseVersion = knownVersion
			state.Changes = changes
			return state, nil
		}
		var loadErr error
		state.File.Scene, loadErr = r.sceneBytes(r.DB.WithContext(ctx), file)
		return state, loadErr
	}
	if len(file.Scene) == 0 {
		var err error
		state.File.Scene, err = r.sceneBytes(r.DB.WithContext(ctx), file)
		if err != nil {
			return state, err
		}
		file = state.File
	}
	// Authorization is checked above on every request. Snapshots are scoped to
	// that file; missing/expired history safely falls back to the current scene.
	r.deltaOnce.Do(func() { r.deltaFlight = syncx.NewSingleFlight(); r.deltaSlots = make(chan struct{}, 4) })
	// Only overlapping requests share work; nothing is cached past completion.
	// Authorization and memberships remain fresh for every caller. The key
	// identifies an immutable snapshot pair, never an actor's response metadata.
	key := file.ID.String() + ":" + strconv.FormatInt(knownVersion, 10) + ":" + strconv.FormatInt(file.CurrentVersion, 10)
	type diff struct {
		changes []domain.SceneChange
		ok      bool
	}
	value, fresh, err := r.deltaFlight.DoEx(key, func() (any, error) {
		select {
		case r.deltaSlots <- struct{}{}:
			defer func() { <-r.deltaSlots }()
		case <-ctx.Done():
			return nil, ctx.Err()
		}
		var previous FileVersion
		err := r.DB.WithContext(ctx).Select("scene").Where("file_id = ? AND version = ?", file.ID, knownVersion).First(&previous).Error
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return diff{}, nil
		}
		if err != nil {
			return nil, err
		}
		var canonical FileVersion
		if err := r.DB.WithContext(ctx).Select("scene").Where("file_id=? AND version=?", file.ID, file.CurrentVersion).First(&canonical).Error; err != nil {
			return diff{}, nil
		}
		changes, ok := domain.SyncDelta(previous.Scene, canonical.Scene)
		return diff{changes, ok}, nil
	})
	if ctx.Err() != nil {
		return state, ctx.Err()
	}
	if err != nil {
		// A cancelled leader must not fail another live caller. Its already
		// authorized, coherent full scene is the safe fallback.
		if !fresh && (errors.Is(err, context.Canceled) || errors.Is(err, context.DeadlineExceeded)) {
			return state, nil
		}
		return state, err
	}
	result := value.(diff)
	if result.ok {
		state.Delta = true
		state.BaseVersion = knownVersion
		state.Changes = result.changes
	}
	return state, nil
}

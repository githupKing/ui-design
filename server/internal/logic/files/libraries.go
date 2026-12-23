package files

import (
	"context"
	"encoding/json"
	"example.com/design-workbench/server/internal/domain"
	"example.com/design-workbench/server/internal/model"
	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"
	"github.com/google/uuid"
	"time"
)

func libraryInfo(r model.LibraryRelease) *types.LibraryInfo {
	at := ""
	if !r.PublishedAt.IsZero() {
		at = r.PublishedAt.UTC().Format(time.RFC3339Nano)
	}
	return &types.LibraryInfo{FileId: r.FileID.String(), Name: r.Name, Version: r.Version, Notes: r.Notes, PublishedAt: at, ComponentCount: r.ComponentCount, GridCount: r.GridCount, StyleCount: r.StyleCount, VariableCount: r.VariableCount}
}
func publishLibrary(ctx context.Context, s *svc.ServiceContext, req *types.PublishLibraryReq) (*types.LibraryInfo, error) {
	user, err := owner(ctx)
	if err != nil {
		return nil, err
	}
	id, err := identifier(req.FileId)
	if err != nil {
		return nil, err
	}
	release, err := s.Workbench.PublishLibrary(ctx, user, id, req.BaseVersion, req.Notes)
	if err != nil {
		return nil, err
	}
	return libraryInfo(release), nil
}
func readLibrary(ctx context.Context, s *svc.ServiceContext, req *types.ReadLibraryReq) (*types.LibraryResp, error) {
	user, err := owner(ctx)
	if err != nil {
		return nil, err
	}
	id, err := identifier(req.FileId)
	if err != nil {
		return nil, err
	}
	if req.Version < 0 {
		return nil, domain.InvalidRequest()
	}
	release, err := s.Workbench.ReadLibrary(ctx, user, id, req.Version)
	if err != nil {
		return nil, err
	}
	var scene any
	if err = json.Unmarshal(release.Scene, &scene); err != nil {
		return nil, err
	}
	return &types.LibraryResp{Library: *libraryInfo(release), Scene: scene}, nil
}
func checkLibraries(ctx context.Context, s *svc.ServiceContext, req *types.CheckLibrariesReq) (*types.CheckLibrariesResp, error) {
	user, err := owner(ctx)
	if err != nil {
		return nil, err
	}
	if len(req.FileIds) > 100 {
		return nil, domain.InvalidRequest()
	}
	ids := make([]uuid.UUID, 0, len(req.FileIds))
	for _, key := range req.FileIds {
		id, err := identifier(key)
		if err != nil {
			return nil, err
		}
		ids = append(ids, id)
	}
	values, err := s.Workbench.CheckLibraries(ctx, user, ids)
	if err != nil {
		return nil, err
	}
	items := make([]types.LibraryInfo, 0, len(values))
	for _, r := range values {
		items = append(items, *libraryInfo(r))
	}
	return &types.CheckLibrariesResp{Items: items}, nil
}

func libraryHistory(ctx context.Context, s *svc.ServiceContext, req *types.LibraryHistoryReq) (*types.LibraryHistoryResp, error) {
	user, err := owner(ctx)
	if err != nil {
		return nil, err
	}
	id, err := identifier(req.FileId)
	if err != nil {
		return nil, err
	}
	values, err := s.Workbench.LibraryHistory(ctx, user, id)
	if err != nil {
		return nil, err
	}
	items := make([]types.LibraryInfo, 0, len(values))
	for _, v := range values {
		items = append(items, *libraryInfo(v))
	}
	return &types.LibraryHistoryResp{Items: items}, nil
}
func libraryCatalog(ctx context.Context, s *svc.ServiceContext) (*types.CheckLibrariesResp, error) {
	user, e := owner(ctx)
	if e != nil {
		return nil, e
	}
	all, e := s.Workbench.LibraryCatalog(ctx, user)
	if e != nil {
		return nil, e
	}
	result := &types.CheckLibrariesResp{Items: []types.LibraryInfo{}}
	for _, v := range all {
		result.Items = append(result.Items, *libraryInfo(v))
	}
	return result, nil
}
func getLibraryAudience(ctx context.Context, s *svc.ServiceContext, q *types.FileIdReq) (*types.LibraryAudienceResp, error) {
	u, e := owner(ctx)
	if e != nil {
		return nil, e
	}
	file, e := identifier(q.FileId)
	if e != nil {
		return nil, e
	}
	a, name, manage, e := s.Workbench.LibraryAudience(ctx, u, file)
	if e != nil {
		return nil, e
	}
	id := ""
	if a.OrganizationID != uuid.Nil {
		id = a.OrganizationID.String()
	}
	return &types.LibraryAudienceResp{OrganizationId: id, OrganizationName: name, Enabled: a.Enabled, CanManage: manage}, nil
}
func setLibraryAudience(ctx context.Context, s *svc.ServiceContext, q *types.LibraryAudienceReq) error {
	u, e := owner(ctx)
	if e != nil {
		return e
	}
	file, e := identifier(q.FileId)
	if e != nil {
		return e
	}
	return s.Workbench.SetLibraryAudience(ctx, u, file, q.Enabled)
}

package ecosystem

import (
	"context"
	"encoding/json"
	"example.com/design-workbench/server/internal/domain"
	"example.com/design-workbench/server/internal/logic/catalog"
	"example.com/design-workbench/server/internal/middleware"
	"example.com/design-workbench/server/internal/model"
	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"
	"github.com/google/uuid"
	"strings"
)

func actor(ctx context.Context) (uuid.UUID, error) {
	u, e := uuid.Parse(middleware.OwnerID(ctx))
	if e != nil || u == uuid.Nil {
		return u, domain.AuthRequired()
	}
	return u, nil
}
func id(v string) (uuid.UUID, error) {
	u, e := uuid.Parse(v)
	if e != nil || u == uuid.Nil {
		return u, domain.InvalidRequest()
	}
	return u, nil
}
func pluginInfo(p model.DesignPlugin, user uuid.UUID) *types.PluginInfo {
	if p.OwnerID != user {
		p.ReviewNote = ""
	}
	org := ""
	if p.OrganizationID != nil {
		org = p.OrganizationID.String()
	}
	return &types.PluginInfo{Id: p.ID.String(), OwnerId: p.OwnerID.String(), OrganizationId: org, Name: p.Name, Description: p.Description, Scope: p.Scope, Version: p.CurrentVersion, InstalledVersion: p.InstalledVersion, Author: p.Author, ReviewStatus: p.ReviewStatus, ReviewNote: p.ReviewNote}
}
func listPlugins(ctx context.Context, s *svc.ServiceContext, q *types.CatalogReq) (*types.PluginsResp, error) {
	u, e := actor(ctx)
	if e != nil {
		return nil, e
	}
	all, total, e := s.Workbench.Plugins(ctx, u, q.Own, q.Installed, q.Search, q.Page)
	if e != nil {
		return nil, e
	}
	r := &types.PluginsResp{Items: []types.PluginInfo{}, Total: total}
	for _, p := range all {
		r.Items = append(r.Items, *pluginInfo(p, u))
	}
	return r, nil
}
func getPlugin(ctx context.Context, s *svc.ServiceContext, q *types.PluginReq) (*types.PluginDetailResp, error) {
	u, e := actor(ctx)
	if e != nil {
		return nil, e
	}
	pid, e := id(q.PluginId)
	if e != nil {
		return nil, e
	}
	p, v, e := s.Workbench.Plugin(ctx, u, pid, q.Version)
	if e != nil {
		return nil, e
	}
	permissions := []string{}
	if e = json.Unmarshal(v.Permissions, &permissions); e != nil {
		return nil, e
	}
	return &types.PluginDetailResp{Plugin: *pluginInfo(p, u), Version: v.Version, Source: v.Source, Hash: v.ContentHash, Permissions: permissions}, nil
}
func publishPlugin(ctx context.Context, s *svc.ServiceContext, q *types.PublishPluginReq) (*types.PluginInfo, error) {
	u, e := actor(ctx)
	if e != nil {
		return nil, e
	}
	pid, e := id(q.PluginId)
	if e != nil {
		return nil, e
	}
	var org *uuid.UUID
	if q.OrganizationId != "" {
		o, e := id(q.OrganizationId)
		if e != nil {
			return nil, e
		}
		org = &o
	}
	permissions, _ := json.Marshal(q.Permissions)
	p, e := s.Workbench.PublishPlugin(ctx, u, model.DesignPlugin{ID: pid, Name: strings.TrimSpace(q.Name), Description: q.Description, Scope: q.Scope, OrganizationID: org}, q.BaseVersion, model.PluginVersion{Source: q.Source, Permissions: permissions}, q.Consent)
	if e != nil {
		return nil, e
	}
	return pluginInfo(p, u), nil
}
func installPlugin(ctx context.Context, s *svc.ServiceContext, q *types.InstallPluginReq) error {
	u, e := actor(ctx)
	if e != nil {
		return e
	}
	pid, e := id(q.PluginId)
	if e != nil {
		return e
	}
	return s.Workbench.InstallPlugin(ctx, u, pid, q.Version, q.Hash)
}
func uninstallPlugin(ctx context.Context, s *svc.ServiceContext, q *types.PluginReq) error {
	u, e := actor(ctx)
	if e != nil {
		return e
	}
	pid, e := id(q.PluginId)
	if e != nil {
		return e
	}
	return s.Workbench.UninstallPlugin(ctx, u, pid)
}
func communityInfo(p model.CommunityResource, user uuid.UUID) *types.CommunityInfo {
	info := catalog.Resource(p)
	if user != p.OwnerID {
		info.ReviewNote, info.SubmissionId = "", ""
	}
	return info
}
func listCommunity(ctx context.Context, s *svc.ServiceContext, q *types.CatalogReq) (*types.CommunityResp, error) {
	u, e := actor(ctx)
	if e != nil {
		return nil, e
	}
	all, total, e := s.Workbench.Community(ctx, u, q.Own, q.Search, q.Page)
	if e != nil {
		return nil, e
	}
	r := &types.CommunityResp{Items: []types.CommunityInfo{}, Total: total}
	for _, p := range all {
		r.Items = append(r.Items, *communityInfo(p, u))
	}
	return r, nil
}
func getCommunity(ctx context.Context, s *svc.ServiceContext, q *types.CommunityReq) (*types.CommunityDetailResp, error) {
	u, e := actor(ctx)
	if e != nil {
		return nil, e
	}
	rid, e := id(q.ResourceId)
	if e != nil {
		return nil, e
	}
	p, e := s.Workbench.CommunityResource(ctx, u, rid)
	if e != nil {
		return nil, e
	}
	var scene any
	if e = json.Unmarshal(p.Scene, &scene); e != nil {
		return nil, e
	}
	return &types.CommunityDetailResp{Resource: *communityInfo(p, u), Scene: scene}, nil
}
func publishCommunity(ctx context.Context, s *svc.ServiceContext, q *types.PublishCommunityReq) (*types.CommunityInfo, error) {
	u, e := actor(ctx)
	if e != nil {
		return nil, e
	}
	rid, e := id(q.ResourceId)
	if e != nil {
		return nil, e
	}
	file, e := id(q.FileId)
	if e != nil {
		return nil, e
	}
	tags, _ := json.Marshal(q.Tags)
	p, e := s.Workbench.PublishCommunity(ctx, u, model.CommunityResource{ID: rid, FileID: file, Title: strings.TrimSpace(q.Title), Description: q.Description, License: q.License, Tags: tags, Published: q.Published}, q.BaseVersion, q.Consent)
	if e != nil {
		return nil, e
	}
	return catalog.Resource(p), nil
}
func withdrawCommunity(ctx context.Context, s *svc.ServiceContext, q *types.CommunityReq) error {
	u, e := actor(ctx)
	if e != nil {
		return e
	}
	rid, e := id(q.ResourceId)
	if e != nil {
		return e
	}
	return s.Workbench.WithdrawCommunity(ctx, u, rid)
}

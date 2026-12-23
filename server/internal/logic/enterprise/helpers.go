package enterprise

import (
	"context"
	"example.com/design-workbench/server/internal/domain"
	"example.com/design-workbench/server/internal/middleware"
	"example.com/design-workbench/server/internal/model"
	"example.com/design-workbench/server/internal/sso"
	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"
	"github.com/google/uuid"
	"strings"
	"time"
)

func actor(ctx context.Context) (uuid.UUID, error) {
	id, e := uuid.Parse(middleware.OwnerID(ctx))
	if e != nil || id == uuid.Nil {
		return id, domain.AuthRequired()
	}
	return id, nil
}
func id(v string) (uuid.UUID, error) {
	id, e := uuid.Parse(v)
	if e != nil || id == uuid.Nil {
		return id, domain.Invalid("标识无效")
	}
	return id, nil
}
func optionalID(v string) (*uuid.UUID, error) {
	if v == "" {
		return nil, nil
	}
	n, e := id(v)
	return &n, e
}
func textID(v *uuid.UUID) string {
	if v == nil {
		return ""
	}
	return v.String()
}
func orgInfo(o model.Organization) *types.OrganizationInfo {
	return &types.OrganizationInfo{Id: o.ID.String(), OwnerId: o.OwnerID.String(), Name: o.Name, Role: o.Role, MemberCount: o.MemberCount}
}
func listOrganizations(ctx context.Context, s *svc.ServiceContext) (*types.OrganizationsResp, error) {
	u, e := actor(ctx)
	if e != nil {
		return nil, e
	}
	all, e := s.Workbench.Organizations(ctx, u)
	if e != nil {
		return nil, e
	}
	r := &types.OrganizationsResp{Items: []types.OrganizationInfo{}}
	for _, o := range all {
		r.Items = append(r.Items, *orgInfo(o))
	}
	return r, nil
}
func createOrganization(ctx context.Context, s *svc.ServiceContext, q *types.CreateOrganizationReq) (*types.OrganizationInfo, error) {
	u, e := actor(ctx)
	if e != nil {
		return nil, e
	}
	request, e := id(q.ClientRequestId)
	if e != nil {
		return nil, e
	}
	o, e := s.Workbench.CreateOrganization(ctx, u, request, strings.TrimSpace(q.Name))
	if e != nil {
		return nil, e
	}
	return orgInfo(o), nil
}
func renameOrganization(ctx context.Context, s *svc.ServiceContext, q *types.RenameOrganizationReq) error {
	u, e := actor(ctx)
	if e != nil {
		return e
	}
	org, e := id(q.OrganizationId)
	if e != nil {
		return e
	}
	return s.Workbench.RenameOrganization(ctx, u, org, strings.TrimSpace(q.Name))
}
func listOrgMembers(ctx context.Context, s *svc.ServiceContext, q *types.OrganizationReq) (*types.OrgMembersResp, error) {
	u, e := actor(ctx)
	if e != nil {
		return nil, e
	}
	org, e := id(q.OrganizationId)
	if e != nil {
		return nil, e
	}
	all, e := s.Workbench.OrgMembers(ctx, u, org)
	if e != nil {
		return nil, e
	}
	r := &types.OrgMembersResp{Items: []types.OrgMemberInfo{}}
	for _, m := range all {
		r.Items = append(r.Items, types.OrgMemberInfo{UserId: m.UserID.String(), Email: m.Email, DisplayName: m.DisplayName, Role: m.Role, Status: m.Status, DepartmentId: textID(m.DepartmentID)})
	}
	return r, nil
}
func updateOrgMember(ctx context.Context, s *svc.ServiceContext, q *types.UpdateOrgMemberReq) error {
	u, e := actor(ctx)
	if e != nil {
		return e
	}
	org, e := id(q.OrganizationId)
	if e != nil {
		return e
	}
	dep, e := optionalID(q.DepartmentId)
	if e != nil {
		return e
	}
	return s.Workbench.UpdateOrgMember(ctx, u, org, q.Account, q.Role, q.Status, dep)
}
func listDepartments(ctx context.Context, s *svc.ServiceContext, q *types.OrganizationReq) (*types.OrgDepartmentsResp, error) {
	u, e := actor(ctx)
	if e != nil {
		return nil, e
	}
	org, e := id(q.OrganizationId)
	if e != nil {
		return nil, e
	}
	all, e := s.Workbench.OrgDepartments(ctx, u, org)
	if e != nil {
		return nil, e
	}
	r := &types.OrgDepartmentsResp{Items: []types.OrgDepartmentInfo{}}
	for _, d := range all {
		r.Items = append(r.Items, types.OrgDepartmentInfo{Id: d.ID.String(), ParentId: textID(d.ParentID), Name: d.Name})
	}
	return r, nil
}
func saveDepartment(ctx context.Context, s *svc.ServiceContext, q *types.SaveDepartmentReq) error {
	u, e := actor(ctx)
	if e != nil {
		return e
	}
	org, e := id(q.OrganizationId)
	if e != nil {
		return e
	}
	dep, e := id(q.DepartmentId)
	if e != nil {
		return e
	}
	parent, e := optionalID(q.ParentId)
	if e != nil {
		return e
	}
	return s.Workbench.SaveDepartment(ctx, u, org, dep, parent, strings.TrimSpace(q.Name))
}
func deleteDepartment(ctx context.Context, s *svc.ServiceContext, q *types.DeleteDepartmentReq) error {
	u, e := actor(ctx)
	if e != nil {
		return e
	}
	org, e := id(q.OrganizationId)
	if e != nil {
		return e
	}
	dep, e := id(q.DepartmentId)
	if e != nil {
		return e
	}
	return s.Workbench.DeleteDepartment(ctx, u, org, dep)
}
func teamOrganization(ctx context.Context, s *svc.ServiceContext, q *types.TeamOrganizationReq) error {
	u, e := actor(ctx)
	if e != nil {
		return e
	}
	team, e := id(q.TeamId)
	if e != nil {
		return e
	}
	org, e := optionalID(q.OrganizationId)
	if e != nil {
		return e
	}
	return s.Workbench.SetTeamOrganization(ctx, u, team, org)
}
func orgAudit(ctx context.Context, s *svc.ServiceContext, q *types.OrgAuditReq) (*types.OrgAuditResp, error) {
	u, e := actor(ctx)
	if e != nil {
		return nil, e
	}
	org, e := id(q.OrganizationId)
	if e != nil {
		return nil, e
	}
	all, total, e := s.Workbench.OrgAudit(ctx, u, org, q.Page)
	if e != nil {
		return nil, e
	}
	r := &types.OrgAuditResp{Items: []types.OrgAuditInfo{}, Total: total}
	for _, a := range all {
		r.Items = append(r.Items, types.OrgAuditInfo{Id: a.ID.String(), ActorId: textID(a.ActorID), Action: a.Action, Subject: a.Subject, CreatedAt: a.CreatedAt.UTC().Format(time.RFC3339)})
	}
	return r, nil
}
func listSSOProviders(ctx context.Context, s *svc.ServiceContext, q *types.OrganizationReq) (*types.SSOProvidersResp, error) {
	u, e := actor(ctx)
	if e != nil {
		return nil, e
	}
	org, e := id(q.OrganizationId)
	if e != nil {
		return nil, e
	}
	all, e := s.Workbench.SSOProviders(ctx, u, org)
	if e != nil {
		return nil, e
	}
	r := &types.SSOProvidersResp{Items: []types.SSOProviderInfo{}}
	for _, p := range all {
		cfg, e := s.SSO.Open(p.ConfigCipher)
		if e != nil {
			return nil, e
		}
		base := s.SSO.BaseURL + "/api/v1/auth/sso/" + p.ID.String()
		r.Items = append(r.Items, types.SSOProviderInfo{Id: p.ID.String(), Name: p.Name, Kind: p.Kind, Enabled: p.Enabled, AllowJit: p.AllowJIT, Issuer: cfg.Issuer, ClientId: cfg.ClientID, Metadata: cfg.Metadata, HasSecret: cfg.ClientSecret != "", MetadataUrl: base + "/metadata", CallbackUrl: base + "/" + p.Kind + "/callback", Revision: p.Revision})
	}
	return r, nil
}
func saveSSOProvider(ctx context.Context, s *svc.ServiceContext, q *types.SaveSSOProviderReq) error {
	u, e := actor(ctx)
	if e != nil {
		return e
	}
	org, e := id(q.OrganizationId)
	if e != nil {
		return e
	}
	pid, e := id(q.ProviderId)
	if e != nil {
		return e
	}
	all, e := s.Workbench.SSOProviders(ctx, u, org)
	if e != nil {
		return e
	}
	cfg := sso.Config{Name: strings.TrimSpace(q.Name), Kind: q.Kind, Issuer: strings.TrimRight(strings.TrimSpace(q.Issuer), "/"), ClientID: strings.TrimSpace(q.ClientId), ClientSecret: q.ClientSecret, Metadata: q.Metadata}
	for _, p := range all {
		if p.ID == pid {
			if p.Kind != q.Kind {
				return domain.Invalid("身份源类型不可变更")
			}
			old, e := s.SSO.Open(p.ConfigCipher)
			if e != nil {
				return e
			}
			if cfg.ClientSecret == "" {
				cfg.ClientSecret = old.ClientSecret
			}
			cfg.PrivateKey = old.PrivateKey
			cfg.Certificate = old.Certificate
		}
	}
	if cfg.Kind == "saml" && cfg.PrivateKey == "" {
		cfg.PrivateKey, cfg.Certificate, e = sso.NewCertificate()
		if e != nil {
			return e
		}
	}
	if q.Enabled {
		e = s.SSO.Validate(ctx, cfg, pid.String())
	} else if cfg.Name == "" || len([]rune(cfg.Name)) > 120 || (cfg.Kind != "oidc" && cfg.Kind != "saml") {
		return domain.Invalid("身份源配置无效")
	}
	if q.Enabled && e != nil {
		return domain.Invalid("身份服务配置验证失败，请检查协议、地址、客户端和元数据配置")
	}
	cipher, e := s.SSO.Seal(cfg)
	if e != nil {
		return e
	}
	return s.Workbench.SaveSSOProvider(ctx, u, model.SSOProvider{ID: pid, Revision: q.Revision, OrganizationID: org, Name: cfg.Name, Kind: cfg.Kind, Enabled: q.Enabled, AllowJIT: q.AllowJit, ConfigCipher: cipher})
}

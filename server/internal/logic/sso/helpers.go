package sso

import (
	"context"
	"encoding/base64"
	"example.com/design-workbench/server/internal/domain"
	"example.com/design-workbench/server/internal/logic/auth"
	"example.com/design-workbench/server/internal/model"
	protocol "example.com/design-workbench/server/internal/sso"
	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"
	"github.com/google/uuid"
	"github.com/zeromicro/go-zero/rest/httpx"
	"net/http"
	"net/url"
	"time"
)

func start(ctx context.Context, s *svc.ServiceContext, q *types.SSOStartReq) (*types.SSOStartResp, error) {
	pid, e := uuid.Parse(q.ProviderId)
	if e != nil {
		return nil, domain.Invalid("企业登录 ID 格式不正确，请复制完整的身份源 ID")
	}
	proof, e := base64.RawURLEncoding.DecodeString(q.Challenge)
	if e != nil || len(proof) != 32 || len(q.Challenge) != 43 {
		return nil, domain.InvalidRequest()
	}
	p, e := s.Workbench.SSOProvider(ctx, pid)
	if e != nil {
		return nil, e
	}
	cfg, e := s.SSO.Open(p.ConfigCipher)
	if e != nil {
		return nil, e
	}
	state, nonce, verifier := protocol.Random(), protocol.Random(), protocol.Random()
	result, e := s.SSO.Begin(ctx, cfg, pid.String(), state, nonce, verifier)
	if e != nil {
		return nil, &domain.Error{Status: 503, Code: "SSO_PROVIDER_UNAVAILABLE", Message: "身份服务暂时不可用，请联系组织管理员"}
	}
	e = s.Workbench.CreateSSOFlow(ctx, model.SSOFlow{ID: uuid.New(), ProviderID: pid, Revision: p.Revision, StateHash: model.SSOStateHash(state), ProofHash: q.Challenge, Nonce: nonce, Verifier: verifier, RequestID: result.RequestID, ExpiresAt: time.Now().Add(5 * time.Minute)})
	if e != nil {
		return nil, e
	}
	return &types.SSOStartResp{Url: result.URL}, nil
}
func exchange(ctx context.Context, s *svc.ServiceContext, q *types.SSOExchangeReq) (*types.LoginResp, error) {
	u, session, refresh, e := s.Workbench.ExchangeSSO(ctx, q.Ticket, q.Verifier)
	if e != nil {
		return nil, e
	}
	return auth.SessionResponse(s, u, session, refresh)
}
func callback(ctx context.Context, s *svc.ServiceContext, q *types.SSOCallbackReq, w http.ResponseWriter, r *http.Request, kind string) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Referrer-Policy", "no-referrer")
	fail := func() { http.Redirect(w, r, s.SSO.BaseURL+"/login/sso#error=verification", http.StatusSeeOther) }
	pid, e := uuid.Parse(q.ProviderId)
	if e != nil {
		fail()
		return
	}
	p, e := s.Workbench.SSOProvider(ctx, pid)
	if e != nil || p.Kind != kind {
		fail()
		return
	}
	state := r.URL.Query().Get("state")
	if kind == "saml" {
		r.Body = http.MaxBytesReader(w, r.Body, 1500000)
		if e = r.ParseForm(); e != nil {
			fail()
			return
		}
		state = r.PostForm.Get("RelayState")
	}
	flow, e := s.Workbench.SSOFlow(ctx, pid, state)
	if e != nil || flow.Revision != p.Revision {
		fail()
		return
	}
	cfg, e := s.SSO.Open(p.ConfigCipher)
	if e != nil {
		fail()
		return
	}
	var identity protocol.Identity
	if kind == "oidc" {
		if r.URL.Query().Get("error") != "" || r.URL.Query().Get("code") == "" {
			fail()
			return
		}
		identity, e = s.SSO.VerifyOIDC(ctx, cfg, pid.String(), r.URL.Query().Get("code"), flow.Nonce, flow.Verifier)
	} else {
		identity, e = s.SSO.VerifySAML(cfg, pid.String(), flow.RequestID, r)
	}
	if e != nil {
		fail()
		return
	}
	ticket, e := s.Workbench.CompleteSSO(ctx, flow, identity)
	if e != nil {
		fail()
		return
	}
	values := url.Values{"ticket": {ticket}, "challenge": {flow.ProofHash}}
	http.Redirect(w, r, s.SSO.BaseURL+"/login/sso#"+values.Encode(), http.StatusSeeOther)
}
func metadata(ctx context.Context, s *svc.ServiceContext, q *types.SSOCallbackReq, w http.ResponseWriter, r *http.Request) {
	pid, e := uuid.Parse(q.ProviderId)
	if e != nil {
		httpx.ErrorCtx(ctx, w, domain.SSOMetadataUnavailable())
		return
	}
	p, e := s.Workbench.SSOMetadataProvider(ctx, pid)
	if e != nil {
		httpx.ErrorCtx(ctx, w, e)
		return
	}
	if p.Kind != "saml" {
		httpx.ErrorCtx(ctx, w, domain.SSOMetadataUnavailable())
		return
	}
	cfg, e := s.SSO.Open(p.ConfigCipher)
	if e != nil {
		httpx.ErrorCtx(ctx, w, e)
		return
	}
	raw, e := s.SSO.Metadata(cfg, pid.String())
	if e != nil {
		httpx.ErrorCtx(ctx, w, e)
		return
	}
	w.Header().Set("Content-Type", "application/samlmetadata+xml")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	_, _ = w.Write(raw)
}

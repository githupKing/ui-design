// Package testidp is an isolated acceptance identity service. It is never wired into the application API.
package testidp

import (
	"crypto"
	"crypto/rsa"
	"crypto/tls"
	"crypto/x509"
	"encoding/json"
	"encoding/xml"
	"errors"
	"example.com/design-workbench/server/internal/sso"
	"github.com/crewjam/saml"
	"github.com/crewjam/saml/logger"
	"github.com/go-jose/go-jose/v4"
	"github.com/golang-jwt/jwt/v4"
	"html/template"
	"net/http"
	"net/url"
	"os"
	"strings"
	"sync"
	"time"
)

type code struct {
	nonce, challenge, redirect string
	expires                    time.Time
}
type pending struct {
	target  string
	expires time.Time
}
type Server struct {
	Base, ClientID, ClientSecret, Redirect, Password string
	SPMetadataFile                                   string
	IDP                                              *saml.IdentityProvider
	key                                              *rsa.PrivateKey
	mu                                               sync.Mutex
	codes                                            map[string]code
	pending                                          map[string]pending
	sessions                                         map[string]time.Time
	providers                                        map[string]*saml.EntityDescriptor
	Claims                                           func(jwt.MapClaims)
}

func New(base, redirect, password string) (*Server, error) {
	private, certificate, e := sso.NewCertificate()
	if e != nil {
		return nil, e
	}
	pair, e := tls.X509KeyPair([]byte(certificate), []byte(private))
	if e != nil {
		return nil, e
	}
	cert, e := x509.ParseCertificate(pair.Certificate[0])
	if e != nil {
		return nil, e
	}
	meta, _ := url.Parse(base + "/saml/metadata")
	entry, _ := url.Parse(base + "/saml/sso")
	s := &Server{Base: base, ClientID: "jiezhou-test", ClientSecret: sso.Random(), Redirect: redirect, Password: password, key: pair.PrivateKey.(*rsa.PrivateKey), codes: map[string]code{}, pending: map[string]pending{}, sessions: map[string]time.Time{}, providers: map[string]*saml.EntityDescriptor{}}
	s.IDP = &saml.IdentityProvider{Signer: pair.PrivateKey.(crypto.Signer), Certificate: cert, MetadataURL: *meta, SSOURL: *entry, ServiceProviderProvider: s, SessionProvider: s, Logger: logger.DefaultLogger}
	return s, nil
}
func (s *Server) RegisterSP(raw []byte) error {
	var d saml.EntityDescriptor
	if e := xml.Unmarshal(raw, &d); e != nil {
		return e
	}
	if len(d.SPSSODescriptors) != 1 || d.EntityID == "" {
		return errors.New("one SP descriptor required")
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	s.providers[d.EntityID] = &d
	return nil
}
func (s *Server) GetServiceProvider(_ *http.Request, id string) (*saml.EntityDescriptor, error) {
	if s.SPMetadataFile != "" {
		if raw, e := os.ReadFile(s.SPMetadataFile); e == nil {
			if e = s.RegisterSP(raw); e != nil {
				return nil, e
			}
		}
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	p := s.providers[id]
	if p == nil {
		return nil, os.ErrNotExist
	}
	return p, nil
}
func (s *Server) GetSession(w http.ResponseWriter, r *http.Request, _ *saml.IdpAuthnRequest) *saml.Session {
	if cookie, e := r.Cookie("test-idp-session"); e == nil {
		s.mu.Lock()
		expires := s.sessions[cookie.Value]
		s.mu.Unlock()
		if expires.After(time.Now()) {
			return &saml.Session{ID: cookie.Value, NameID: "qa-saml-user", CreateTime: time.Now(), ExpireTime: expires, UserName: "qa-user", UserCommonName: "SSO acceptance user", CustomAttributes: []saml.Attribute{{Name: "displayName", Values: []saml.AttributeValue{{Value: "SSO acceptance user"}}}}}
		}
	}
	key := sso.Random()
	s.mu.Lock()
	for k, p := range s.pending {
		if p.expires.Before(time.Now()) {
			delete(s.pending, k)
		}
	}
	s.pending[key] = pending{target: r.URL.RequestURI(), expires: time.Now().Add(time.Minute)}
	s.mu.Unlock()
	renderLogin(w, "/saml/login", url.Values{"pending": {key}}, "")
	return nil
}

var login = template.Must(template.New("login").Parse(`<!doctype html><html lang="zh"><meta charset="utf-8"><title>企业身份服务验收</title><style>body{font:16px system-ui;background:#f5f7fb;margin:0;display:grid;place-items:center;min-height:100vh}form{padding:36px;background:white;border:1px solid #e1e6ef;border-radius:16px;width:360px}label{display:grid;gap:8px;margin:18px 0}input,button{font:inherit;padding:12px;border:1px solid #cdd4e0;border-radius:6px}button{background:#356cef;color:white;width:100%}small{color:#7b8596}</style><form method="post" action="{{.Action}}"><h1>测试身份服务</h1><small>仅用于企业登录验收</small>{{range $key,$values := .Values}}{{range $value := $values}}<input type="hidden" name="{{$key}}" value="{{$value}}">{{end}}{{end}}<label>测试用户<input name="username" required autocomplete="username" value="qa-user"></label><label>测试密码<input type="password" required name="password" autocomplete="current-password"></label><p role="alert">{{.Error}}</p><button>登录测试身份服务</button></form></html>`))

func renderLogin(w http.ResponseWriter, action string, values url.Values, err string) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	_ = login.Execute(w, map[string]any{"Action": action, "Values": values, "Error": err})
}
func (s *Server) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Referrer-Policy", "no-referrer")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	r.Body = http.MaxBytesReader(w, r.Body, 1500000)
	switch r.URL.Path {
	case "/oidc/.well-known/openid-configuration":
		jsonResponse(w, map[string]any{"issuer": s.Base + "/oidc", "authorization_endpoint": s.Base + "/oidc/authorize", "token_endpoint": s.Base + "/oidc/token", "jwks_uri": s.Base + "/oidc/jwks", "response_types_supported": []string{"code"}, "subject_types_supported": []string{"public"}, "id_token_signing_alg_values_supported": []string{"RS256"}, "code_challenge_methods_supported": []string{"S256"}, "token_endpoint_auth_methods_supported": []string{"client_secret_basic", "client_secret_post"}})
	case "/oidc/jwks":
		jsonResponse(w, jose.JSONWebKeySet{Keys: []jose.JSONWebKey{{Key: &s.key.PublicKey, KeyID: "acceptance", Algorithm: "RS256", Use: "sig"}}})
	case "/oidc/authorize":
		s.authorize(w, r)
	case "/oidc/token":
		s.token(w, r)
	case "/saml/metadata":
		w.Header().Set("Content-Type", "application/samlmetadata+xml")
		_ = xml.NewEncoder(w).Encode(s.IDP.Metadata())
	case "/saml/sso":
		s.IDP.ServeSSO(w, r)
	case "/saml/login":
		if r.Method != "POST" || r.ParseForm() != nil {
			http.Error(w, "invalid login", 400)
			return
		}
		s.mu.Lock()
		p, ok := s.pending[r.PostForm.Get("pending")]
		if ok {
			delete(s.pending, r.PostForm.Get("pending"))
		}
		s.mu.Unlock()
		if !ok || !p.expires.After(time.Now()) || r.PostForm.Get("username") != "qa-user" || r.PostForm.Get("password") != s.Password {
			http.Error(w, "test authentication failed; restart login", 401)
			return
		}
		token := sso.Random()
		s.mu.Lock()
		s.sessions[token] = time.Now().Add(10 * time.Minute)
		s.mu.Unlock()
		http.SetCookie(w, &http.Cookie{Name: "test-idp-session", Value: token, Path: "/saml", HttpOnly: true, Secure: strings.HasPrefix(s.Base, "https://"), SameSite: http.SameSiteLaxMode, MaxAge: 600})
		http.Redirect(w, r, p.target, http.StatusSeeOther)
	default:
		http.NotFound(w, r)
	}
}
func jsonResponse(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(v)
}
func (s *Server) authorize(w http.ResponseWriter, r *http.Request) {
	if e := r.ParseForm(); e != nil {
		http.Error(w, "bad request", 400)
		return
	}
	q := r.Form
	if q.Get("client_id") != s.ClientID || q.Get("redirect_uri") != s.Redirect || q.Get("response_type") != "code" || q.Get("code_challenge_method") != "S256" || q.Get("nonce") == "" || q.Get("state") == "" {
		http.Error(w, "unregistered client or invalid request", 400)
		return
	}
	if r.Method != "POST" {
		renderLogin(w, "/oidc/authorize", q, "")
		return
	}
	if q.Get("username") != "qa-user" || q.Get("password") != s.Password {
		q.Del("password")
		q.Del("username")
		renderLogin(w, "/oidc/authorize", q, "账号或密码错误")
		return
	}
	value := sso.Random()
	s.mu.Lock()
	for k, c := range s.codes {
		if c.expires.Before(time.Now()) {
			delete(s.codes, k)
		}
	}
	s.codes[value] = code{nonce: q.Get("nonce"), challenge: q.Get("code_challenge"), redirect: q.Get("redirect_uri"), expires: time.Now().Add(time.Minute)}
	s.mu.Unlock()
	target, _ := url.Parse(s.Redirect)
	values := target.Query()
	values.Set("code", value)
	values.Set("state", q.Get("state"))
	target.RawQuery = values.Encode()
	http.Redirect(w, r, target.String(), http.StatusSeeOther)
}
func (s *Server) token(w http.ResponseWriter, r *http.Request) {
	if r.Method != "POST" || r.ParseForm() != nil {
		http.Error(w, "invalid request", 400)
		return
	}
	client, secret, ok := r.BasicAuth()
	if !ok {
		client = r.PostForm.Get("client_id")
		secret = r.PostForm.Get("client_secret")
	}
	if client != s.ClientID || secret != s.ClientSecret {
		http.Error(w, "invalid client", 401)
		return
	}
	s.mu.Lock()
	c, ok := s.codes[r.PostForm.Get("code")]
	if ok {
		delete(s.codes, r.PostForm.Get("code"))
	}
	s.mu.Unlock()
	if !ok || !c.expires.After(time.Now()) || c.redirect != r.PostForm.Get("redirect_uri") || sso.Challenge(r.PostForm.Get("code_verifier")) != c.challenge {
		http.Error(w, "invalid grant", 400)
		return
	}
	now := time.Now()
	claims := jwt.MapClaims{"iss": s.Base + "/oidc", "sub": "qa-oidc-user", "aud": s.ClientID, "iat": now.Unix(), "exp": now.Add(5 * time.Minute).Unix(), "nonce": c.nonce, "name": "SSO acceptance user"}
	if s.Claims != nil {
		s.Claims(claims)
	}
	token := jwt.NewWithClaims(jwt.SigningMethodRS256, claims)
	token.Header["kid"] = "acceptance"
	raw, e := token.SignedString(s.key)
	if e != nil {
		http.Error(w, "signing failed", 500)
		return
	}
	jsonResponse(w, map[string]any{"access_token": sso.Random(), "token_type": "Bearer", "expires_in": 300, "id_token": raw})
}

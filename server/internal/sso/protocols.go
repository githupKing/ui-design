package sso

import (
	"context"
	"crypto"
	"crypto/subtle"
	"crypto/tls"
	"crypto/x509"
	"encoding/xml"
	"errors"
	"github.com/coreos/go-oidc/v3/oidc"
	"github.com/crewjam/saml"
	dsig "github.com/russellhaering/goxmldsig"
	"golang.org/x/oauth2"
	"net/http"
	"net/url"
	"strings"
	"time"
)

type Identity struct {
	Subject, Name, AssertionID string
	AssertionExpires           time.Time
}
type Start struct{ URL, RequestID string }

func (c *Client) callback(id, kind string) string {
	return c.BaseURL + "/api/v1/auth/sso/" + id + "/" + kind + "/callback"
}
func (c *Client) OIDC(ctx context.Context, config Config) (*oidc.Provider, error) {
	if e := c.CheckURL(config.Issuer); e != nil {
		return nil, e
	}
	p, e := oidc.NewProvider(oidc.ClientContext(ctx, c.HTTP), config.Issuer)
	if e != nil {
		return nil, e
	}
	if e = c.CheckURL(p.Endpoint().AuthURL); e != nil {
		return nil, e
	}
	if e = c.CheckURL(p.Endpoint().TokenURL); e != nil {
		return nil, e
	}
	return p, nil
}
func (c *Client) OAuth(p *oidc.Provider, config Config, id string) oauth2.Config {
	return oauth2.Config{ClientID: config.ClientID, ClientSecret: config.ClientSecret, Endpoint: p.Endpoint(), RedirectURL: c.callback(id, "oidc"), Scopes: []string{oidc.ScopeOpenID, "profile"}}
}
func (c *Client) SAML(config Config, id string) (*saml.ServiceProvider, error) {
	if len(config.Metadata) > 1<<20 || !strings.Contains(config.Metadata, "EntityDescriptor") {
		return nil, errors.New("SAML metadata is missing or too large")
	}
	var metadata saml.EntityDescriptor
	if e := xml.Unmarshal([]byte(config.Metadata), &metadata); e != nil {
		return nil, e
	}
	if metadata.EntityID == "" || len(metadata.IDPSSODescriptors) != 1 {
		return nil, errors.New("SAML metadata must describe exactly one IdP")
	}
	if !metadata.ValidUntil.IsZero() && metadata.ValidUntil.Before(time.Now()) {
		return nil, errors.New("SAML metadata has expired")
	}
	found := false
	for _, entry := range metadata.IDPSSODescriptors[0].SingleSignOnServices {
		if entry.Binding == saml.HTTPRedirectBinding {
			found = true
			if e := c.CheckURL(entry.Location); e != nil {
				return nil, e
			}
		}
	}
	if !found {
		return nil, errors.New("SAML IdP must support HTTP-Redirect requests")
	}
	sp, e := c.serviceProvider(config, id)
	if e != nil {
		return nil, e
	}
	sp.IDPMetadata = &metadata
	return sp, nil
}

// SP metadata is needed before an administrator can configure the IdP. It only
// contains our public certificate and endpoints, so it does not require an
// enabled provider or any IdP metadata/network request.
func (c *Client) serviceProvider(config Config, id string) (*saml.ServiceProvider, error) {
	pair, e := tls.X509KeyPair([]byte(config.Certificate), []byte(config.PrivateKey))
	if e != nil {
		return nil, e
	}
	cert, e := x509.ParseCertificate(pair.Certificate[0])
	if e != nil {
		return nil, e
	}
	if cert.NotAfter.Before(time.Now()) {
		return nil, errors.New("SAML service provider certificate has expired")
	}
	metadataURL, _ := url.Parse(c.BaseURL + "/api/v1/auth/sso/" + id + "/metadata")
	acs, _ := url.Parse(c.callback(id, "saml"))
	sp := &saml.ServiceProvider{EntityID: metadataURL.String(), MetadataURL: *metadataURL, AcsURL: *acs, Certificate: cert, HTTPClient: c.HTTP, SignatureMethod: dsig.RSASHA256SignatureMethod, AllowIDPInitiated: false}
	signer, ok := pair.PrivateKey.(crypto.Signer)
	if !ok {
		return nil, errors.New("invalid SAML signing key")
	}
	sp.Key = signer
	return sp, nil
}
func (c *Client) Validate(ctx context.Context, config Config, id string) error {
	if strings.TrimSpace(config.Name) == "" || len([]rune(config.Name)) > 120 {
		return errors.New("身份源名称需要 1–120 个字符")
	}
	switch config.Kind {
	case "oidc":
		if config.ClientID == "" || len(config.ClientID) > 512 || len(config.ClientSecret) > 4096 {
			return errors.New("OIDC client 配置无效")
		}
		_, e := c.OIDC(ctx, config)
		return e
	case "saml":
		_, e := c.SAML(config, id)
		return e
	default:
		return errors.New("仅支持 OIDC 或 SAML")
	}
}
func (c *Client) Begin(ctx context.Context, config Config, id, state, nonce, verifier string) (Start, error) {
	if config.Kind == "oidc" {
		p, e := c.OIDC(ctx, config)
		if e != nil {
			return Start{}, e
		}
		oauth := c.OAuth(p, config, id)
		return Start{URL: oauth.AuthCodeURL(state, oidc.Nonce(nonce), oauth2.S256ChallengeOption(verifier))}, nil
	}
	sp, e := c.SAML(config, id)
	if e != nil {
		return Start{}, e
	}
	request, e := sp.MakeAuthenticationRequest(sp.GetSSOBindingLocation(saml.HTTPRedirectBinding), saml.HTTPRedirectBinding, saml.HTTPPostBinding)
	if e != nil {
		return Start{}, e
	}
	u, e := request.Redirect(state, sp)
	if e != nil {
		return Start{}, e
	}
	return Start{URL: u.String(), RequestID: request.ID}, nil
}
func (c *Client) VerifyOIDC(ctx context.Context, config Config, id, code, nonce, verifier string) (Identity, error) {
	p, e := c.OIDC(ctx, config)
	if e != nil {
		return Identity{}, e
	}
	oauth := c.OAuth(p, config, id)
	token, e := oauth.Exchange(oidc.ClientContext(ctx, c.HTTP), code, oauth2.VerifierOption(verifier))
	if e != nil {
		return Identity{}, errors.New("identity token exchange failed")
	}
	raw, ok := token.Extra("id_token").(string)
	if !ok {
		return Identity{}, errors.New("missing ID token")
	}
	verified, e := p.Verifier(&oidc.Config{ClientID: config.ClientID}).Verify(oidc.ClientContext(ctx, c.HTTP), raw)
	if e != nil {
		return Identity{}, errors.New("identity token validation failed")
	}
	if subtle.ConstantTimeCompare([]byte(verified.Nonce), []byte(nonce)) != 1 || verified.Subject == "" || len(verified.Subject) > 512 {
		return Identity{}, errors.New("identity nonce or subject invalid")
	}
	var claims struct {
		Name string `json:"name"`
	}
	if e = verified.Claims(&claims); e != nil {
		return Identity{}, e
	}
	return Identity{Subject: verified.Subject, Name: claims.Name}, nil
}
func (c *Client) VerifySAML(config Config, id, requestID string, r *http.Request) (Identity, error) {
	if requestID == "" || r.PostForm.Get("SAMLResponse") == "" {
		return Identity{}, errors.New("missing SAML response")
	}
	sp, e := c.SAML(config, id)
	if e != nil {
		return Identity{}, e
	}
	assertion, e := sp.ParseResponse(r, []string{requestID})
	if e != nil {
		return Identity{}, errors.New("SAML signature or assertion validation failed")
	}
	if assertion.Subject == nil || assertion.Subject.NameID == nil || assertion.Subject.NameID.Value == "" || len(assertion.Subject.NameID.Value) > 512 || assertion.ID == "" {
		return Identity{}, errors.New("invalid SAML subject")
	}
	name := ""
	for _, statement := range assertion.AttributeStatements {
		for _, a := range statement.Attributes {
			if a.Name == "displayName" || a.Name == "name" {
				if len(a.Values) > 0 {
					name = a.Values[0].Value
				}
			}
		}
	}
	return Identity{Subject: assertion.Subject.NameID.Value, Name: name, AssertionID: assertion.ID, AssertionExpires: time.Now().Add(24 * time.Hour)}, nil
}
func (c *Client) Metadata(config Config, id string) ([]byte, error) {
	sp, e := c.serviceProvider(config, id)
	if e != nil {
		return nil, e
	}
	return xml.MarshalIndent(sp.Metadata(), "", "  ")
}

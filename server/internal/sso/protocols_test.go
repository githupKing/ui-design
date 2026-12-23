package sso_test

import (
	"context"
	"encoding/base64"
	"encoding/xml"
	"example.com/design-workbench/server/internal/sso"
	"example.com/design-workbench/server/internal/testidp"
	"github.com/crewjam/saml"
	"github.com/golang-jwt/jwt/v4"
	"html"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"regexp"
	"strings"
	"testing"
	"time"
)

func setup(t *testing.T) (*sso.Client, *testidp.Server, *httptest.Server) {
	t.Helper()
	var handler http.Handler
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { handler.ServeHTTP(w, r) }))
	t.Cleanup(server.Close)
	idp, e := testidp.New(server.URL, "https://design.example.test/api/v1/auth/sso/provider/oidc/callback", "test-password-only")
	if e != nil {
		t.Fatal(e)
	}
	handler = idp
	client, e := sso.New("https://design.example.test", strings.Repeat("s", 32), server.URL)
	if e != nil {
		t.Fatal(e)
	}
	return client, idp, server
}
func oidcCode(t *testing.T, c *sso.Client, idp *testidp.Server, cfg sso.Config, nonce, verifier string) string {
	t.Helper()
	start, e := c.Begin(context.Background(), cfg, "provider", "request-state", nonce, verifier)
	if e != nil {
		t.Fatal(e)
	}
	u, _ := url.Parse(start.URL)
	values := u.Query()
	values.Set("username", "qa-user")
	values.Set("password", "test-password-only")
	httpClient := &http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	response, e := httpClient.PostForm(idp.Base+"/oidc/authorize", values)
	if e != nil {
		t.Fatal(e)
	}
	defer response.Body.Close()
	next, e := url.Parse(response.Header.Get("Location"))
	if e != nil || next.Query().Get("code") == "" {
		body, _ := io.ReadAll(response.Body)
		t.Fatalf("authorization failed: %d %s", response.StatusCode, body)
	}
	if next.Query().Get("state") != "request-state" {
		t.Fatal("state not returned")
	}
	return next.Query().Get("code")
}
func TestOIDCAuthorizationCodeAndClaims(t *testing.T) {
	c, idp, _ := setup(t)
	cfg := sso.Config{Name: "OIDC", Kind: "oidc", Issuer: idp.Base + "/oidc", ClientID: idp.ClientID, ClientSecret: idp.ClientSecret}
	for name, mutate := range map[string]func(jwt.MapClaims){"valid": nil, "expired": func(m jwt.MapClaims) { m["exp"] = time.Now().Add(-time.Hour).Unix() }, "issuer": func(m jwt.MapClaims) { m["iss"] = "https://different.example" }, "audience": func(m jwt.MapClaims) { m["aud"] = "wrong-client" }, "nonce": func(m jwt.MapClaims) { m["nonce"] = "wrong-nonce" }} {
		t.Run(name, func(t *testing.T) {
			idp.Claims = mutate
			verifier := sso.Random()
			code := oidcCode(t, c, idp, cfg, "bound-nonce", verifier)
			identity, e := c.VerifyOIDC(context.Background(), cfg, "provider", code, "bound-nonce", verifier)
			if name == "valid" {
				if e != nil || identity.Subject != "qa-oidc-user" {
					t.Fatal(identity, e)
				}
			} else if e == nil {
				t.Fatal("untrusted claims accepted")
			}
			if _, e = c.VerifyOIDC(context.Background(), cfg, "provider", code, "bound-nonce", verifier); e == nil {
				t.Fatal("authorization code reused")
			}
		})
	}
	idp.Claims = nil
	code := oidcCode(t, c, idp, cfg, "nonce", sso.Random())
	if _, e := c.VerifyOIDC(context.Background(), cfg, "provider", code, "nonce", sso.Random()); e == nil {
		t.Fatal("incorrect PKCE accepted")
	}
}
func TestSAMLBootstrapMetadataBeforeIdentityConfiguration(t *testing.T) {
	c, e := sso.New("https://design.example.test", "bootstrap-secret-at-least-32-characters", "")
	if e != nil {
		t.Fatal(e)
	}
	key, certificate, e := sso.NewCertificate()
	if e != nil {
		t.Fatal(e)
	}
	cfg := sso.Config{Name: "SAML draft", Kind: "saml", PrivateKey: key, Certificate: certificate}
	raw, e := c.Metadata(cfg, "draft")
	if e != nil {
		t.Fatal(e)
	}
	var metadata saml.EntityDescriptor
	if e = xml.Unmarshal(raw, &metadata); e != nil {
		t.Fatal(e)
	}
	if metadata.EntityID != "https://design.example.test/api/v1/auth/sso/draft/metadata" || len(metadata.SPSSODescriptors) != 1 || len(metadata.SPSSODescriptors[0].KeyDescriptors) == 0 {
		t.Fatal("SP bootstrap metadata is incomplete")
	}
	if strings.Contains(string(raw), "PRIVATE KEY") {
		t.Fatal("private key leaked")
	}
	if e = c.Validate(context.Background(), cfg, "draft"); e == nil {
		t.Fatal("incomplete draft accepted for login")
	}
}

func TestSAMLSPInitiatedSignedAssertion(t *testing.T) {
	c, idp, _ := setup(t)
	key, cert, e := sso.NewCertificate()
	if e != nil {
		t.Fatal(e)
	}
	metadata, _ := xml.Marshal(idp.IDP.Metadata())
	cfg := sso.Config{Name: "SAML", Kind: "saml", Metadata: string(metadata), PrivateKey: key, Certificate: cert}
	spMetadata, e := c.Metadata(cfg, "provider")
	if e != nil {
		t.Fatal(e)
	}
	if e = idp.RegisterSP(spMetadata); e != nil {
		t.Fatal(e)
	}
	start, e := c.Begin(context.Background(), cfg, "provider", sso.Random(), "", "")
	if e != nil {
		t.Fatal(e)
	}
	// A browser first authenticates at the test IdP. The resulting signed form is then posted to the SP.
	client := &http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	response, e := client.Get(start.URL)
	if e != nil {
		t.Fatal(e)
	}
	raw, _ := io.ReadAll(response.Body)
	response.Body.Close()
	match := regexp.MustCompile(`name="pending" value="([^"]+)"`).FindSubmatch(raw)
	if len(match) != 2 {
		t.Fatalf("missing IdP login: %s", raw)
	}
	login, e := client.PostForm(idp.Base+"/saml/login", url.Values{"username": {"qa-user"}, "password": {"test-password-only"}, "pending": {string(match[1])}})
	if e != nil {
		t.Fatal(e)
	}
	login.Body.Close()
	request, _ := http.NewRequest("GET", start.URL, nil)
	for _, cookie := range login.Cookies() {
		request.AddCookie(cookie)
	}
	response, e = client.Do(request)
	if e != nil {
		t.Fatal(e)
	}
	raw, _ = io.ReadAll(response.Body)
	response.Body.Close()
	match = regexp.MustCompile(`name="SAMLResponse" value="([^"]+)"`).FindSubmatch(raw)
	if len(match) != 2 {
		t.Fatalf("missing signed response: %s", raw)
	}
	encoded := html.UnescapeString(string(match[1]))
	post := func(value string) *http.Request {
		r := httptest.NewRequest("POST", "https://design.example.test/api/v1/auth/sso/provider/saml/callback", strings.NewReader(url.Values{"SAMLResponse": {value}}.Encode()))
		r.Header.Set("Content-Type", "application/x-www-form-urlencoded")
		_ = r.ParseForm()
		return r
	}
	identity, e := c.VerifySAML(cfg, "provider", start.RequestID, post(encoded))
	if e != nil || identity.Subject != "qa-saml-user" || identity.AssertionID == "" {
		t.Fatal(identity, e)
	}
	if _, e = c.VerifySAML(cfg, "provider", "wrong-request", post(encoded)); e == nil {
		t.Fatal("wrong InResponseTo accepted")
	}
	decoded, _ := base64.StdEncoding.DecodeString(encoded)
	// Assertions are encrypted for this SP. Tampering with their ciphertext must fail before trust is granted.
	re := regexp.MustCompile(`(<[^>]*CipherValue>)([^<]+)(</[^>]*CipherValue>)`)
	tampered := re.ReplaceAllStringFunc(string(decoded), func(v string) string {
		parts := re.FindStringSubmatch(v)
		data := []byte(parts[2])
		if data[0] == 'A' {
			data[0] = 'B'
		} else {
			data[0] = 'A'
		}
		return parts[1] + string(data) + parts[3]
	})
	if tampered == string(decoded) {
		t.Fatal("ciphertext not found for tamper test")
	}
	if _, e = c.VerifySAML(cfg, "provider", start.RequestID, post(base64.StdEncoding.EncodeToString([]byte(tampered)))); e == nil {
		t.Fatal("tampered encrypted assertion accepted")
	}
	other, _ := testidp.New(idp.Base, "https://unused.example.test", "test-password-only")
	wrongMetadata, _ := xml.Marshal(other.IDP.Metadata())
	wrong := cfg
	wrong.Metadata = string(wrongMetadata)
	if _, e = c.VerifySAML(wrong, "provider", start.RequestID, post(encoded)); e == nil {
		t.Fatal("untrusted signing certificate accepted")
	}
	if _, e = c.VerifySAML(cfg, "other-provider", start.RequestID, post(encoded)); e == nil {
		t.Fatal("wrong recipient/audience accepted")
	}
}
func TestProviderSecretEncryptionAndEndpointGuard(t *testing.T) {
	c, e := sso.New("https://design.example.test", strings.Repeat("s", 32), "")
	if e != nil {
		t.Fatal(e)
	}
	cfg := sso.Config{Kind: "oidc", ClientSecret: "private-test-secret"}
	raw, e := c.Seal(cfg)
	if e != nil {
		t.Fatal(e)
	}
	if strings.Contains(string(raw), cfg.ClientSecret) {
		t.Fatal("stored plaintext secret")
	}
	read, e := c.Open(raw)
	if e != nil || read.ClientSecret != cfg.ClientSecret {
		t.Fatal(e)
	}
	raw[len(raw)-1] ^= 1
	if _, e = c.Open(raw); e == nil {
		t.Fatal("tampered ciphertext accepted")
	}
	for _, u := range []string{"http://example.com", "https://127.0.0.1", "https://169.254.169.254", "https://user:pass@example.com", "file:///etc/passwd", "https://localhost"} {
		if c.CheckURL(u) == nil {
			t.Fatal("restricted endpoint accepted", u)
		}
	}
	if c.CheckURL("https://login.example.com") != nil {
		t.Fatal("HTTPS identity endpoint rejected")
	}
}

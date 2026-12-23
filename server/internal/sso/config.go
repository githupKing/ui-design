package sso

import (
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/hmac"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"errors"
	"math/big"
	"net"
	"net/http"
	"net/url"
	"strings"
	"time"
)

type Config struct {
	Name         string `json:"name"`
	Kind         string `json:"kind"`
	Issuer       string `json:"issuer"`
	ClientID     string `json:"clientId"`
	ClientSecret string `json:"clientSecret"`
	Metadata     string `json:"metadata"`
	PrivateKey   string `json:"privateKey,omitempty"`
	Certificate  string `json:"certificate,omitempty"`
}
type Client struct {
	BaseURL     string
	Key         []byte
	HTTP        *http.Client
	testOrigins map[string]bool
}

func New(base, secret, testOrigins string) (*Client, error) {
	u, e := url.Parse(strings.TrimRight(base, "/"))
	if e != nil || u.Host == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" || (u.Scheme != "https" && u.Scheme != "http") {
		return nil, errors.New("invalid SSO application base URL")
	}
	h := hmac.New(sha256.New, []byte(secret))
	h.Write([]byte("jiezhou/enterprise/secrets/v1"))
	c := &Client{BaseURL: u.String(), Key: h.Sum(nil), testOrigins: map[string]bool{}}
	for _, origin := range strings.Split(testOrigins, ",") {
		if origin = strings.TrimSpace(origin); origin != "" {
			v, e := url.Parse(origin)
			if e != nil || v.Host == "" || v.User != nil || v.Path != "" || v.RawQuery != "" || v.Fragment != "" || (v.Scheme != "https" && v.Scheme != "http") {
				return nil, errors.New("invalid explicit SSO test origin")
			}
			c.testOrigins[v.Scheme+"://"+v.Host] = true
		}
	}
	tr := &http.Transport{TLSHandshakeTimeout: 5 * time.Second, ResponseHeaderTimeout: 8 * time.Second, MaxIdleConns: 10, IdleConnTimeout: 30 * time.Second}
	tr.DialContext = func(ctx context.Context, network, address string) (net.Conn, error) {
		host, port, e := net.SplitHostPort(address)
		if e != nil {
			return nil, e
		}
		ips, e := net.DefaultResolver.LookupIPAddr(ctx, host)
		if e != nil {
			return nil, e
		}
		allowed := c.testOrigins["http://"+address] || c.testOrigins["https://"+address] || c.testOrigins["https://"+host] && port == "443"
		for _, ip := range ips {
			if !allowed && !publicIP(ip.IP) {
				return nil, errors.New("identity endpoint resolves to a restricted network")
			}
		}
		if len(ips) == 0 {
			return nil, errors.New("empty identity endpoint address")
		}
		return (&net.Dialer{Timeout: 5 * time.Second}).DialContext(ctx, network, net.JoinHostPort(ips[0].IP.String(), port))
	}
	c.HTTP = &http.Client{Transport: guardTransport{c, tr}, Timeout: 10 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	return c, nil
}
func publicIP(ip net.IP) bool {
	return ip.IsGlobalUnicast() && !ip.IsPrivate() && !ip.IsLoopback() && !ip.IsLinkLocalUnicast() && !ip.IsUnspecified() && !(&net.IPNet{IP: net.IPv4(100, 64, 0, 0), Mask: net.CIDRMask(10, 32)}).Contains(ip)
}
func (c *Client) CheckURL(raw string) error {
	u, e := url.Parse(raw)
	if e != nil || u.Host == "" || u.User != nil || u.Fragment != "" {
		return errors.New("identity URL is invalid")
	}
	if c.testOrigins[u.Scheme+"://"+u.Host] {
		return nil
	}
	if u.Scheme != "https" {
		return errors.New("identity endpoints require HTTPS")
	}
	if ip := net.ParseIP(u.Hostname()); ip != nil && !publicIP(ip) {
		return errors.New("identity endpoints must use a public address")
	}
	if strings.EqualFold(u.Hostname(), "localhost") || strings.HasSuffix(strings.ToLower(u.Hostname()), ".localhost") {
		return errors.New("local identity endpoints require an explicit test origin")
	}
	return nil
}

type guardTransport struct {
	c *Client
	t http.RoundTripper
}

func (t guardTransport) RoundTrip(r *http.Request) (*http.Response, error) {
	if e := t.c.CheckURL(r.URL.String()); e != nil {
		return nil, e
	}
	return t.t.RoundTrip(r)
}
func (c *Client) Seal(config Config) ([]byte, error) {
	raw, e := json.Marshal(config)
	if e != nil {
		return nil, e
	}
	block, e := aes.NewCipher(c.Key)
	if e != nil {
		return nil, e
	}
	gcm, e := cipher.NewGCM(block)
	if e != nil {
		return nil, e
	}
	nonce := make([]byte, gcm.NonceSize())
	if _, e = rand.Read(nonce); e != nil {
		return nil, e
	}
	return gcm.Seal(nonce, nonce, raw, []byte("enterprise-provider-v1")), nil
}
func (c *Client) Open(raw []byte) (Config, error) {
	var config Config
	block, e := aes.NewCipher(c.Key)
	if e != nil {
		return config, e
	}
	gcm, e := cipher.NewGCM(block)
	if e != nil {
		return config, e
	}
	if len(raw) < gcm.NonceSize() {
		return config, errors.New("invalid provider ciphertext")
	}
	plain, e := gcm.Open(nil, raw[:gcm.NonceSize()], raw[gcm.NonceSize():], []byte("enterprise-provider-v1"))
	if e != nil {
		return config, e
	}
	e = json.Unmarshal(plain, &config)
	return config, e
}
func Random() string {
	raw := make([]byte, 32)
	if _, e := rand.Read(raw); e != nil {
		panic(e)
	}
	return base64.RawURLEncoding.EncodeToString(raw)
}
func Challenge(value string) string {
	h := sha256.Sum256([]byte(value))
	return base64.RawURLEncoding.EncodeToString(h[:])
}
func NewCertificate() (string, string, error) {
	key, e := rsa.GenerateKey(rand.Reader, 2048)
	if e != nil {
		return "", "", e
	}
	serial, e := rand.Int(rand.Reader, new(big.Int).Lsh(big.NewInt(1), 120))
	if e != nil {
		return "", "", e
	}
	template := x509.Certificate{SerialNumber: serial, Subject: pkix.Name{CommonName: "Jiezhou SAML service provider"}, NotBefore: time.Now().Add(-time.Hour), NotAfter: time.Now().AddDate(3, 0, 0), KeyUsage: x509.KeyUsageDigitalSignature | x509.KeyUsageKeyEncipherment}
	der, e := x509.CreateCertificate(rand.Reader, &template, &template, &key.PublicKey, key)
	if e != nil {
		return "", "", e
	}
	return string(pem.EncodeToMemory(&pem.Block{Type: "RSA PRIVATE KEY", Bytes: x509.MarshalPKCS1PrivateKey(key)})), string(pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: der})), nil
}

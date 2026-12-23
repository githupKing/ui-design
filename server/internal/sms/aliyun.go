package sms

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"

	"github.com/google/uuid"
)

const aliyunEndpoint = "https://dysmsapi.aliyuncs.com/"

type aliyunCredentials struct {
	AccessKeyID     string `json:"accessKeyId"`
	AccessKeySecret string `json:"accessKeySecret"`
	SignName        string `json:"signName"`
	TemplateCode    string `json:"templateCode"`
	CodeParameter   string `json:"codeParameter"`
}
type Aliyun struct {
	credentials aliyunCredentials
	client      *http.Client
}

// DeliveryError contains only bounded provider identifiers, never its raw
// response, signed URL, phone, OTP or credentials.
type DeliveryError struct{ Code, RequestID string }

func (e *DeliveryError) Error() string {
	return "SMS delivery failed: " + e.Code + " (" + e.RequestID + ")"
}
func safeProviderID(value string) string {
	if regexp.MustCompile(`^[a-zA-Z0-9_.-]{1,100}$`).MatchString(value) {
		return value
	}
	return "UNKNOWN"
}
func newAliyun(path string) (*Aliyun, error) {
	if !filepath.IsAbs(path) {
		return nil, errors.New("SMS AliyunFile must be absolute")
	}
	info, err := os.Stat(path)
	if err != nil || !info.Mode().IsRegular() || info.Size() > 65536 || info.Mode().Perm()&0027 != 0 {
		return nil, errors.New("SMS credential file must be private and readable by the service account")
	}
	f, err := os.Open(path)
	if err != nil {
		return nil, errors.New("SMS credential file is unreadable")
	}
	defer f.Close()
	var c aliyunCredentials
	d := json.NewDecoder(io.LimitReader(f, 65537))
	d.DisallowUnknownFields()
	if d.Decode(&c) != nil {
		return nil, errors.New("invalid SMS credential file")
	}
	if c.CodeParameter == "" {
		c.CodeParameter = "code"
	}
	if !regexp.MustCompile(`^[a-zA-Z0-9]{16,64}$`).MatchString(c.AccessKeyID) || len(c.AccessKeySecret) < 16 || len(c.AccessKeySecret) > 128 || strings.ContainsAny(c.AccessKeySecret, "\r\n\t ") || strings.TrimSpace(c.SignName) == "" || len(c.SignName) > 384 || !regexp.MustCompile(`^SMS_[0-9]+$`).MatchString(c.TemplateCode) || !regexp.MustCompile(`^[a-zA-Z][a-zA-Z0-9_]{0,63}$`).MatchString(c.CodeParameter) {
		return nil, errors.New("incomplete SMS credentials, signature or template")
	}
	return &Aliyun{credentials: c, client: &http.Client{Timeout: 5 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}}, nil
}
func hashHex(value string) string {
	sum := sha256.Sum256([]byte(value))
	return hex.EncodeToString(sum[:])
}
func canonicalQuery(q url.Values) string { return strings.ReplaceAll(q.Encode(), "+", "%20") }

// ACS3 signing follows the official V3 algorithm. The official known-answer
// vector is tested separately from our SendSms request assembly.
func signACS3(req *http.Request, id, secret string) {
	headers := map[string]string{"host": req.URL.Host}
	for name, values := range req.Header {
		key := strings.ToLower(name)
		if strings.HasPrefix(key, "x-acs-") || key == "content-type" {
			headers[key] = strings.TrimSpace(strings.Join(values, ","))
		}
	}
	keys := make([]string, 0, len(headers))
	for key := range headers {
		keys = append(keys, key)
	}
	sort.Strings(keys)
	var canonical strings.Builder
	for _, key := range keys {
		canonical.WriteString(key + ":" + headers[key] + "\n")
	}
	signed := strings.Join(keys, ";")
	raw := req.Method + "\n" + req.URL.EscapedPath() + "\n" + req.URL.RawQuery + "\n" + canonical.String() + "\n" + signed + "\n" + req.Header.Get("x-acs-content-sha256")
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte("ACS3-HMAC-SHA256\n" + hashHex(raw)))
	req.Header.Set("Authorization", "ACS3-HMAC-SHA256 Credential="+id+",SignedHeaders="+signed+",Signature="+hex.EncodeToString(mac.Sum(nil)))
}
func (a *Aliyun) Send(ctx context.Context, m Message) error {
	if !regexp.MustCompile(`^1[3-9][0-9]{9}$`).MatchString(m.Phone) || !regexp.MustCompile(`^[0-9]{6}$`).MatchString(m.Code) || !m.ExpiresAt.After(time.Now()) {
		return &DeliveryError{Code: "INVALID_MESSAGE"}
	}
	param, _ := json.Marshal(map[string]string{a.credentials.CodeParameter: m.Code})
	q := url.Values{"PhoneNumbers": {m.Phone}, "SignName": {a.credentials.SignName}, "TemplateCode": {a.credentials.TemplateCode}, "TemplateParam": {string(param)}, "OutId": {m.ChallengeID}}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, aliyunEndpoint+"?"+canonicalQuery(q), nil)
	if err != nil {
		return &DeliveryError{Code: "INVALID_REQUEST"}
	}
	req.Header.Set("x-acs-action", "SendSms")
	req.Header.Set("x-acs-version", "2017-05-25")
	req.Header.Set("x-acs-date", time.Now().UTC().Format("2006-01-02T15:04:05Z"))
	req.Header.Set("x-acs-signature-nonce", uuid.NewString())
	req.Header.Set("x-acs-content-sha256", hashHex(""))
	req.Header.Set("Accept", "application/json")
	signACS3(req, a.credentials.AccessKeyID, a.credentials.AccessKeySecret)
	// SendSms is not idempotent: no automatic retries on timeout or provider errors.
	response, err := a.client.Do(req)
	if err != nil {
		return &DeliveryError{Code: "NETWORK_ERROR"}
	}
	defer response.Body.Close()
	raw, err := io.ReadAll(io.LimitReader(response.Body, 65537))
	if err != nil || len(raw) > 65536 {
		return &DeliveryError{Code: "INVALID_RESPONSE"}
	}
	var result struct{ Code, RequestId, BizId string }
	if json.Unmarshal(raw, &result) != nil {
		return &DeliveryError{Code: "INVALID_RESPONSE"}
	}
	if response.StatusCode != http.StatusOK || result.Code != "OK" || result.BizId == "" {
		code := result.Code
		if code == "" {
			code = fmt.Sprintf("HTTP_%d", response.StatusCode)
		}
		return &DeliveryError{Code: safeProviderID(code), RequestID: safeProviderID(result.RequestId)}
	}
	return nil
}

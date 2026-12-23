package sms

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func TestACS3OfficialKnownAnswer(t *testing.T) {
	// https://www.alibabacloud.com/help/en/sdk/product-overview/v3-request-structure-and-signature
	r, _ := http.NewRequest("POST", "https://ecs.cn-shanghai.aliyuncs.com/?ImageId=win2019_1809_x64_dtc_zh-cn_40G_alibase_20230811.vhd&RegionId=cn-shanghai", nil)
	r.Header.Set("x-acs-action", "RunInstances")
	r.Header.Set("x-acs-version", "2014-05-26")
	r.Header.Set("x-acs-date", "2023-10-26T10:22:32Z")
	r.Header.Set("x-acs-signature-nonce", "3156853299f313e23d1673dc12e1703d")
	r.Header.Set("x-acs-content-sha256", hashHex(""))
	signACS3(r, "YourAccessKeyId", "YourAccessKeySecret")
	if !strings.HasSuffix(r.Header.Get("Authorization"), "Signature=06563a9e1b43f5dfe96b81484da74bceab24a1d853912eee15083a6f0f3283c0") {
		t.Fatal("official ACS3 vector mismatch")
	}
}
func TestAliyunConfigurationAndPreviewIsolation(t *testing.T) {
	path := filepath.Join(t.TempDir(), "credentials.json")
	c := aliyunCredentials{AccessKeyID: "testAccessKeyId01", AccessKeySecret: "testAccessKeySecret", SignName: "短信测试", TemplateCode: "SMS_123456"}
	raw, _ := json.Marshal(c)
	if e := os.WriteFile(path, raw, 0600); e != nil {
		t.Fatal(e)
	}
	s, e := New(Config{Mode: "aliyun", AliyunFile: path})
	if e != nil || s == nil {
		t.Fatal(e)
	}
	if s.(*Aliyun).credentials.CodeParameter != "code" {
		t.Fatal("missing default code parameter")
	}
	os.Chmod(path, 0644)
	if _, e = New(Config{Mode: "aliyun", AliyunFile: path}); e == nil {
		t.Fatal("world-readable credentials accepted")
	}
	if _, e = New(Config{Mode: "preview", PreviewDirectory: filepath.Join(t.TempDir(), "preview"), AliyunFile: "/missing/credentials.json"}); e != nil {
		t.Fatal("preview inspected live credentials", e)
	}
}
func TestAliyunSendSmsValidationAndFailures(t *testing.T) {
	c := aliyunCredentials{AccessKeyID: "testAccessKeyId01", AccessKeySecret: "testAccessKeySecret", SignName: "测试 + 签名&", TemplateCode: "SMS_123456", CodeParameter: "code"}
	m := Message{ChallengeID: "01234567-1234-4567-89ab-123456789012", Phone: "19900000001", Code: "012345", Purpose: "signin", ExpiresAt: time.Now().Add(time.Minute)}
	calls := 0
	client := &Aliyun{credentials: c, client: &http.Client{Transport: roundTripFunc(func(r *http.Request) (*http.Response, error) {
		calls++
		if r.Method != "POST" || r.URL.Scheme != "https" || r.URL.Host != "dysmsapi.aliyuncs.com" || r.Header.Get("x-acs-action") != "SendSms" || r.Header.Get("x-acs-version") != "2017-05-25" {
			t.Fatal("unexpected destination or API")
		}
		q := r.URL.Query()
		var values map[string]string
		if q.Get("PhoneNumbers") != m.Phone || q.Get("SignName") != c.SignName || q.Get("OutId") != m.ChallengeID || json.Unmarshal([]byte(q.Get("TemplateParam")), &values) != nil || values["code"] != "012345" || strings.Contains(r.URL.RawQuery, "+") {
			t.Fatal("incorrect SMS payload")
		}
		return &http.Response{StatusCode: 200, Header: make(http.Header), Body: io.NopCloser(strings.NewReader(`{"Code":"OK","RequestId":"req-1","BizId":"biz-1"}`))}, nil
	})}}
	if e := client.Send(context.Background(), m); e != nil {
		t.Fatal(e)
	}
	bad := m
	bad.Phone += ";19900000002"
	if client.Send(context.Background(), bad) == nil || calls != 1 {
		t.Fatal("batch recipient accepted")
	}
	for _, result := range []struct {
		status int
		body   string
	}{{200, `{"Code":"isv.SMS_SIGNATURE_ILLEGAL","Message":"secret must not escape","RequestId":"req-2"}`}, {200, `{"Code":"OK"}`}, {302, `{}`}, {500, strings.Repeat("x", 65537)}} {
		client.client.Transport = roundTripFunc(func(*http.Request) (*http.Response, error) {
			calls++
			return &http.Response{StatusCode: result.status, Header: make(http.Header), Body: io.NopCloser(strings.NewReader(result.body))}, nil
		})
		before := calls
		e := client.Send(context.Background(), m)
		if e == nil || calls != before+1 || strings.Contains(e.Error(), "must not escape") {
			t.Fatal("provider error leaked, retried or accepted", e)
		}
	}
	client.client.Transport = roundTripFunc(func(*http.Request) (*http.Response, error) { calls++; return nil, errors.New("secret signed URL") })
	before := calls
	e := client.Send(context.Background(), m)
	if e == nil || strings.Contains(e.Error(), "secret") || calls != before+1 {
		t.Fatal("network error leaked or retried", e)
	}
}

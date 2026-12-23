package payments

import (
	"context"
	"crypto/rand"
	"crypto/rsa"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"
)

func testClient(t *testing.T) (*Client, *rsa.PrivateKey) {
	t.Helper()
	merchant, e := rsa.GenerateKey(rand.Reader, 2048)
	if e != nil {
		t.Fatal(e)
	}
	provider, e := rsa.GenerateKey(rand.Reader, 2048)
	if e != nil {
		t.Fatal(e)
	}
	return &Client{config: Config{AppID: "2026000000000001", SellerID: "2088000000000001", Gateway: "https://openapi.alipay.com/gateway.do", NotifyURL: "https://design.test/api/v1/payments/alipay/notify", ReturnURL: "https://design.test/billing"}, private: merchant, public: &provider.PublicKey, http: &http.Client{Timeout: time.Second}}, provider
}
func TestCheckoutSignatureAndFixedAmount(t *testing.T) {
	c, _ := testClient(t)
	u, e := c.Checkout("00000000-0000-0000-0000-000000000001", "个人年度套餐", 9900, time.Now().Add(30*time.Minute))
	if e != nil {
		t.Fatal(e)
	}
	parsed, _ := url.Parse(u)
	p := parsed.Query()
	if e = verify(&c.private.PublicKey, []byte(canonical(p, false)), p.Get("sign")); e != nil {
		t.Fatal(e)
	}
	var b map[string]string
	if json.Unmarshal([]byte(p.Get("biz_content")), &b) != nil {
		t.Fatal("bad JSON")
	}
	if b["out_trade_no"] != "00000000000000000000000000000001" || b["total_amount"] != "99.00" || b["product_code"] != "FAST_INSTANT_TRADE_PAY" {
		t.Fatal(b)
	}
	p.Set("biz_content", "tampered")
	if verify(&c.private.PublicKey, []byte(canonical(p, false)), p.Get("sign")) == nil {
		t.Fatal("tampering accepted")
	}
}
func TestVerifiedNotificationRejectsForgeryAndAmbiguity(t *testing.T) {
	c, key := testClient(t)
	p := url.Values{"app_id": {c.config.AppID}, "seller_id": {c.config.SellerID}, "charset": {"utf-8"}, "sign_type": {"RSA2"}, "out_trade_no": {"00000000000000000000000000000001"}, "trade_no": {"provider123"}, "trade_status": {"TRADE_SUCCESS"}, "total_amount": {"99.00"}, "subject": {"社区 & 设计"}}
	signature, _ := sign(key, []byte(canonical(p, true)))
	p.Set("sign", signature)
	v, e := c.Notification(p)
	if e != nil || v.Amount != 9900 {
		t.Fatal(v, e)
	}
	for _, mutate := range []func(url.Values){func(v url.Values) { v.Set("total_amount", "0.01") }, func(v url.Values) { v.Add("total_amount", "99.00") }, func(v url.Values) { v.Set("sign_type", "RSA") }, func(v url.Values) { v.Set("seller_id", "2088000000000002") }} {
		v, _ := url.ParseQuery(p.Encode())
		mutate(v)
		if _, e = c.Notification(v); e == nil {
			t.Fatal("invalid notification accepted")
		}
	}
}
func TestQueryVerifiesOriginalJSONBeforeTrustingStatus(t *testing.T) {
	c, key := testClient(t)
	raw := `{"code":"10000", "out_trade_no":"00000000000000000000000000000001","trade_no":"p1","trade_status":"TRADE_SUCCESS","total_amount":"599.00"}`
	bad := false
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if e := r.ParseForm(); e != nil {
			t.Error(e)
		}
		if e := verify(&c.private.PublicKey, []byte(canonical(r.PostForm, false)), r.PostForm.Get("sign")); e != nil {
			t.Error(e)
		}
		sig, _ := sign(key, []byte(raw))
		body := raw
		if bad {
			body = strings.Replace(raw, "599.00", "99.00", 1)
		}
		signature, _ := json.Marshal(sig)
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"alipay_trade_query_response":` + body + `,"sign":` + string(signature) + `}`))
	}))
	defer server.Close()
	c.config.Gateway = server.URL
	result, e := c.Query(context.Background(), "00000000-0000-0000-0000-000000000001")
	if e != nil || result.Amount != 59900 {
		t.Fatal(result, e)
	}
	bad = true
	if _, e = c.Query(context.Background(), "00000000-0000-0000-0000-000000000001"); e == nil {
		t.Fatal("unsigned status accepted")
	}
}
func TestAmountsAreExactCents(t *testing.T) {
	for value, want := range map[string]int64{"99": 9900, "99.0": 9900, "99.00": 9900, "599.00": 59900, "0.01": 1} {
		got, e := ParseAmount(value)
		if e != nil || got != want {
			t.Fatal(value, got, e)
		}
	}
	for _, v := range []string{"99.001", "-99", "NaN", "1e2", "+99", "099", " 99", "99."} {
		if _, e := ParseAmount(v); e == nil {
			t.Fatal("accepted", v)
		}
	}
}

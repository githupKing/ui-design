package payments

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestRefundProtocolRequiresConfirmedFundsAndSameRequest(t *testing.T) {
	c, key := testClient(t)
	const order = "00000000-0000-0000-0000-000000000001"
	const request = "00000000-0000-0000-0000-000000000002"
	payload := `{"code":"10000","out_trade_no":"00000000000000000000000000000001","trade_no":"trade1","refund_fee":"99.00","fund_change":"Y"}`
	tamper := false
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if e := r.ParseForm(); e != nil {
			t.Error(e)
		}
		if e := verify(&c.private.PublicKey, []byte(canonical(r.PostForm, false)), r.PostForm.Get("sign")); e != nil {
			t.Error(e)
		}
		var biz map[string]string
		if e := json.Unmarshal([]byte(r.PostForm.Get("biz_content")), &biz); e != nil {
			t.Error(e)
		}
		if biz["out_trade_no"] != TradeID(order) || biz["trade_no"] != "trade1" || biz["out_request_no"] != TradeID(request) {
			t.Error("refund correlation changed")
		}
		method := r.PostForm.Get("method")
		if method == "alipay.trade.refund" && biz["refund_amount"] != "99.00" {
			t.Error("refund amount changed")
		}
		sig, _ := sign(key, []byte(payload))
		signature, _ := json.Marshal(sig)
		body := payload
		if tamper {
			body = strings.Replace(body, "99.00", "1.00", 1)
		}
		_, _ = w.Write([]byte(`{"` + strings.ReplaceAll(method, ".", "_") + `_response":` + body + `,"sign":` + string(signature) + `}`))
	}))
	defer server.Close()
	c.config.Gateway = server.URL
	call := func(query bool) (RefundResult, error) {
		if query {
			return c.QueryRefund(context.Background(), order, "trade1", request, 9900)
		}
		return c.Refund(context.Background(), order, "trade1", request, 9900)
	}
	result, e := call(false)
	if e != nil || !result.Success || result.Amount != 9900 {
		t.Fatal(result, e)
	}
	// Repeated submissions retain the original provider idempotency key.
	_, e = call(false)
	if e != nil {
		t.Fatal(e)
	}
	payload = strings.Replace(payload, `"fund_change":"Y"`, `"fund_change":"N"`, 1)
	result, e = call(false)
	if e != nil || result.Success {
		t.Fatal("N is not refund completion", result, e)
	}
	payload = strings.Replace(payload, `,"fund_change":"N"`, "", 1)
	result, e = call(false)
	if e != nil || result.Success {
		t.Fatal("missing fund_change is not completion", result, e)
	}
	tamper = true
	if _, e = call(false); !errors.Is(e, ErrUnverified) {
		t.Fatal("tampered refund accepted", e)
	}
	tamper = false
	query := `{"code":"10000","out_trade_no":"00000000000000000000000000000001","trade_no":"trade1","out_request_no":"00000000000000000000000000000002","refund_amount":"99.00","total_amount":"99.00","refund_status":"REFUND_SUCCESS"}`
	payload = query
	result, e = call(true)
	if e != nil || !result.Success {
		t.Fatal(result, e)
	}
	payload = strings.Replace(query, `,"refund_status":"REFUND_SUCCESS"`, "", 1)
	result, e = call(true)
	if e != nil || result.Success {
		t.Fatal("request acceptance is not completion", result, e)
	}
	for _, bad := range []string{
		strings.Replace(query, `"trade1"`, `"another-trade"`, 1),
		strings.Replace(query, `00000000000000000000000000000002`, `00000000000000000000000000000003`, 1),
		strings.Replace(query, `"refund_amount":"99.00"`, `"refund_amount":"1.00"`, 1),
		strings.Replace(query, `"total_amount":"99.00"`, `"total_amount":"599.00"`, 1),
	} {
		payload = bad
		if _, e = call(true); !errors.Is(e, ErrUnverified) {
			t.Fatal("mismatched signed response accepted", e)
		}
	}
	payload = `{"code":"10000"}`
	if _, e = call(true); !errors.Is(e, ErrRefundNotFound) {
		t.Fatal("empty refund query accepted", e)
	}
	payload = `{"code":"40004","sub_code":"ACQ.REFUND_NOT_EXIST"}`
	if _, e = call(true); !errors.Is(e, ErrRefundNotFound) {
		t.Fatal(e)
	}
	payload = `{"code":"40004","sub_code":"ACQ.SYSTEM_ERROR","sub_msg":"provider secret"}`
	if _, e = call(false); ErrorCode(e) != "ACQ.SYSTEM_ERROR" {
		t.Fatal(e)
	}
	payload = `{"code":"40004","sub_code":"unsafe message / secret"}`
	if _, e = call(false); ErrorCode(e) != "PROVIDER_UNAVAILABLE" {
		t.Fatal("raw provider detail leaked", e)
	}
}

func TestCloseVerifiesTradeBinding(t *testing.T) {
	c, key := testClient(t)
	const id = "00000000-0000-0000-0000-000000000001"
	raw := `{"code":"10000","out_trade_no":"00000000000000000000000000000001","trade_no":"trade1"}`
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		sig, _ := sign(key, []byte(raw))
		signature, _ := json.Marshal(sig)
		_, _ = w.Write([]byte(`{"alipay_trade_close_response":` + raw + `,"sign":` + string(signature) + `}`))
	}))
	defer server.Close()
	c.config.Gateway = server.URL
	if e := c.Close(context.Background(), id, "trade1"); e != nil {
		t.Fatal(e)
	}
	raw = strings.Replace(raw, `"trade1"`, `"wrong"`, 1)
	if e := c.Close(context.Background(), id, "trade1"); !errors.Is(e, ErrUnverified) {
		t.Fatal("wrong trade closed", e)
	}
}

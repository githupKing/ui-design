package payments

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"regexp"
	"strings"
)

// Only verified, bounded provider codes may enter logs or API responses.
type ProviderError struct{ Code string }

func (e *ProviderError) Error() string { return e.Code }

var ErrRefundNotFound = errors.New("Alipay refund not found")
var ErrUnavailable = errors.New("Alipay temporarily unavailable")

func ErrorCode(err error) string {
	if err == nil {
		return ""
	}
	var p *ProviderError
	if errors.As(err, &p) {
		return p.Code
	}
	if errors.Is(err, ErrNotFound) {
		return "TRADE_NOT_FOUND"
	}
	if errors.Is(err, ErrRefundNotFound) {
		return "REFUND_NOT_FOUND"
	}
	if errors.Is(err, ErrUnverified) {
		return "UNVERIFIED_RESPONSE"
	}
	return "PROVIDER_UNAVAILABLE"
}
func (c *Client) invoke(ctx context.Context, method string, biz map[string]string) (json.RawMessage, error) {
	p, e := c.params(method, biz)
	if e != nil {
		return nil, e
	}
	body, e := c.signed(p)
	if e != nil {
		return nil, e
	}
	req, e := http.NewRequestWithContext(ctx, http.MethodPost, c.config.Gateway, strings.NewReader(body))
	if e != nil {
		return nil, e
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded;charset=utf-8")
	resp, e := c.http.Do(req)
	if e != nil {
		return nil, ErrUnavailable
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, ErrUnavailable
	}
	raw, e := io.ReadAll(io.LimitReader(resp.Body, (1<<20)+1))
	if e != nil || len(raw) > 1<<20 {
		return nil, ErrUnverified
	}
	var envelope map[string]json.RawMessage
	if json.Unmarshal(raw, &envelope) != nil {
		return nil, ErrUnverified
	}
	payload := envelope[strings.ReplaceAll(method, ".", "_")+"_response"]
	var signature string
	if len(payload) == 0 || json.Unmarshal(envelope["sign"], &signature) != nil || verify(c.public, payload, signature) != nil {
		return nil, ErrUnverified
	}
	var result struct {
		Code    string `json:"code"`
		SubCode string `json:"sub_code"`
	}
	if json.Unmarshal(payload, &result) != nil {
		return nil, ErrUnverified
	}
	if result.Code != "10000" {
		switch result.SubCode {
		case "ACQ.TRADE_NOT_EXIST":
			return nil, ErrNotFound
		case "ACQ.REFUND_NOT_EXIST":
			return nil, ErrRefundNotFound
		}
		if !regexp.MustCompile(`^[A-Z0-9_.]{1,96}$`).MatchString(result.SubCode) {
			return nil, ErrUnavailable
		}
		return nil, &ProviderError{Code: result.SubCode}
	}
	return payload, nil
}

type RefundResult struct {
	OrderID, TradeNo, RequestID, AppID, SellerID string
	Amount                                       int64
	Success                                      bool
}

func (c *Client) Close(ctx context.Context, id, trade string) error {
	raw, e := c.invoke(ctx, "alipay.trade.close", map[string]string{"out_trade_no": TradeID(id), "trade_no": trade})
	if e != nil {
		return e
	}
	var v struct {
		OrderID string `json:"out_trade_no"`
		TradeNo string `json:"trade_no"`
	}
	if json.Unmarshal(raw, &v) != nil || v.OrderID != TradeID(id) || v.TradeNo != trade {
		return ErrUnverified
	}
	return nil
}
func (c *Client) Refund(ctx context.Context, id, trade, request string, amount int64) (RefundResult, error) {
	if amount <= 0 || !regexp.MustCompile(`^[a-f0-9]{32}$`).MatchString(TradeID(request)) {
		return RefundResult{}, ErrUnverified
	}
	raw, e := c.invoke(ctx, "alipay.trade.refund", map[string]string{"out_trade_no": TradeID(id), "trade_no": trade, "out_request_no": TradeID(request), "refund_amount": fmt.Sprintf("%d.%02d", amount/100, amount%100)})
	if e != nil {
		return RefundResult{}, e
	}
	var v struct {
		OrderID    string `json:"out_trade_no"`
		TradeNo    string `json:"trade_no"`
		Amount     string `json:"refund_fee"`
		FundChange string `json:"fund_change"`
	}
	if json.Unmarshal(raw, &v) != nil || v.OrderID != TradeID(id) || v.TradeNo != trade {
		return RefundResult{}, ErrUnverified
	}
	got, e := ParseAmount(v.Amount)
	if e != nil || got != amount {
		return RefundResult{}, ErrUnverified
	}
	// fund_change=N (including an idempotent response) requires a separate query.
	return RefundResult{OrderID: v.OrderID, TradeNo: v.TradeNo, RequestID: TradeID(request), Amount: got, AppID: c.config.AppID, SellerID: c.config.SellerID, Success: v.FundChange == "Y"}, nil
}
func (c *Client) QueryRefund(ctx context.Context, id, trade, request string, amount int64) (RefundResult, error) {
	raw, e := c.invoke(ctx, "alipay.trade.fastpay.refund.query", map[string]string{"out_trade_no": TradeID(id), "trade_no": trade, "out_request_no": TradeID(request)})
	if e != nil {
		return RefundResult{}, e
	}
	var v struct {
		OrderID   string `json:"out_trade_no"`
		TradeNo   string `json:"trade_no"`
		RequestID string `json:"out_request_no"`
		Amount    string `json:"refund_amount"`
		Total     string `json:"total_amount"`
		Status    string `json:"refund_status"`
	}
	if json.Unmarshal(raw, &v) != nil {
		return RefundResult{}, ErrUnverified
	}
	// An empty success envelope is not proof of a refund; retain the job for reconciliation.
	if v.Status == "" && v.OrderID == "" && v.TradeNo == "" && v.RequestID == "" {
		return RefundResult{}, ErrRefundNotFound
	}
	if v.OrderID != TradeID(id) || v.TradeNo != trade || v.RequestID != TradeID(request) {
		return RefundResult{}, ErrUnverified
	}
	got, e := ParseAmount(v.Amount)
	if e != nil || got != amount {
		return RefundResult{}, ErrUnverified
	}
	if v.Total != "" {
		total, e := ParseAmount(v.Total)
		if e != nil || total != amount {
			return RefundResult{}, ErrUnverified
		}
	}
	return RefundResult{OrderID: v.OrderID, TradeNo: v.TradeNo, RequestID: v.RequestID, Amount: got, AppID: c.config.AppID, SellerID: c.config.SellerID, Success: v.Status == "REFUND_SUCCESS"}, nil
}

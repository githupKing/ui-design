// Package payments implements Alipay's public-key RSA2 page-pay protocol.
package payments

import (
	"context"
	"crypto"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
)

type Config struct {
	Enabled        bool   `json:",default=false"`
	AppID          string `json:",optional"`
	SellerID       string `json:",optional"`
	Gateway        string `json:",default=https://openapi.alipay.com/gateway.do"`
	PrivateKeyFile string `json:",optional"`
	PublicKeyFile  string `json:",optional"`
	NotifyURL      string `json:",optional"`
	ReturnURL      string `json:",optional"`
}
type Client struct {
	config  Config
	private *rsa.PrivateKey
	public  *rsa.PublicKey
	http    *http.Client
}
type Result struct {
	OrderID, TradeNo, AppID, SellerID, Status string
	Amount                                    int64
}

var ErrUnverified = errors.New("invalid Alipay response")
var ErrNotFound = errors.New("Alipay trade not found")
var shanghai = time.FixedZone("Asia/Shanghai", 8*60*60)

func New(c Config) (*Client, error) {
	if !c.Enabled {
		return nil, nil
	}
	if c.Gateway == "" {
		c.Gateway = "https://openapi.alipay.com/gateway.do"
	}
	if c.Gateway != "https://openapi.alipay.com/gateway.do" && c.Gateway != "https://openapi-sandbox.dl.alipaydev.com/gateway.do" {
		return nil, errors.New("unsupported Alipay gateway")
	}
	if !regexp.MustCompile(`^\d{16,32}$`).MatchString(c.AppID) || !regexp.MustCompile(`^2088\d{12}$`).MatchString(c.SellerID) {
		return nil, errors.New("Alipay app and seller identifiers are required")
	}
	for _, value := range []string{c.NotifyURL, c.ReturnURL} {
		u, e := url.Parse(value)
		if e != nil || u.Scheme != "https" || u.Host == "" || u.User != nil || u.Fragment != "" || u.RawQuery != "" || len(value) > 220 {
			return nil, errors.New("Alipay callback URLs must use HTTPS without query or fragment")
		}
	}
	privateBytes, e := os.ReadFile(c.PrivateKeyFile)
	if e != nil {
		return nil, errors.New("cannot read Alipay application private key")
	}
	block, _ := pem.Decode(privateBytes)
	if block == nil {
		return nil, errors.New("application private key must be PEM")
	}
	var key *rsa.PrivateKey
	if block.Type == "RSA PRIVATE KEY" {
		key, e = x509.ParsePKCS1PrivateKey(block.Bytes)
	} else {
		var value any
		value, e = x509.ParsePKCS8PrivateKey(block.Bytes)
		key, _ = value.(*rsa.PrivateKey)
	}
	if e != nil || key == nil || key.N.BitLen() < 2048 {
		return nil, errors.New("application key must be RSA 2048 or stronger")
	}
	publicBytes, e := os.ReadFile(c.PublicKeyFile)
	if e != nil {
		return nil, errors.New("cannot read Alipay public key")
	}
	block, _ = pem.Decode(publicBytes)
	if block == nil {
		return nil, errors.New("Alipay public key must be PEM")
	}
	value, e := x509.ParsePKIXPublicKey(block.Bytes)
	pub, ok := value.(*rsa.PublicKey)
	if e != nil || !ok || pub.N.BitLen() < 2048 {
		return nil, errors.New("Alipay public key must be RSA 2048 or stronger")
	}
	return &Client{config: c, private: key, public: pub, http: &http.Client{Timeout: 6 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}}, nil
}
func (c *Client) Identity() (string, string) { return c.config.AppID, c.config.SellerID }
func canonical(values url.Values, notification bool) string {
	keys := []string{}
	for key, v := range values {
		if key != "sign" && (!notification || key != "sign_type") && len(v) == 1 && v[0] != "" {
			keys = append(keys, key)
		}
	}
	sort.Strings(keys)
	parts := make([]string, 0, len(keys))
	for _, key := range keys {
		parts = append(parts, key+"="+values.Get(key))
	}
	return strings.Join(parts, "&")
}
func sign(key *rsa.PrivateKey, data []byte) (string, error) {
	hash := sha256.Sum256(data)
	signature, err := rsa.SignPKCS1v15(rand.Reader, key, crypto.SHA256, hash[:])
	return base64.StdEncoding.EncodeToString(signature), err
}
func verify(key *rsa.PublicKey, data []byte, signature string) error {
	bytes, err := base64.StdEncoding.DecodeString(signature)
	if err != nil {
		return ErrUnverified
	}
	hash := sha256.Sum256(data)
	if rsa.VerifyPKCS1v15(key, crypto.SHA256, hash[:], bytes) != nil {
		return ErrUnverified
	}
	return nil
}
func (c *Client) params(method string, business any) (url.Values, error) {
	body, err := json.Marshal(business)
	if err != nil {
		return nil, err
	}
	return url.Values{"app_id": {c.config.AppID}, "method": {method}, "format": {"JSON"}, "charset": {"utf-8"}, "sign_type": {"RSA2"}, "timestamp": {time.Now().In(shanghai).Format("2006-01-02 15:04:05")}, "version": {"1.0"}, "biz_content": {string(body)}}, nil
}
func (c *Client) signed(p url.Values) (string, error) {
	sig, e := sign(c.private, []byte(canonical(p, false)))
	if e != nil {
		return "", e
	}
	p.Set("sign", sig)
	return p.Encode(), nil
}

// Trade numbers contain only letters, digits and underscores. UUID hyphens are removed.
func TradeID(id string) string { return strings.ReplaceAll(id, "-", "") }
func (c *Client) Checkout(id, name string, amount int64, expires time.Time) (string, error) {
	if !expires.After(time.Now().Add(time.Minute)) {
		return "", errors.New("订单即将到期，请核对状态后重新下单")
	}
	p, e := c.params("alipay.trade.page.pay", map[string]any{"out_trade_no": TradeID(id), "subject": name, "total_amount": fmt.Sprintf("%d.%02d", amount/100, amount%100), "product_code": "FAST_INSTANT_TRADE_PAY", "time_expire": expires.In(shanghai).Format("2006-01-02 15:04:05")})
	if e != nil {
		return "", e
	}
	p.Set("notify_url", c.config.NotifyURL)
	p.Set("return_url", c.config.ReturnURL+"?order="+url.QueryEscape(id))
	query, e := c.signed(p)
	return c.config.Gateway + "?" + query, e
}
func ParseAmount(value string) (int64, error) {
	if !regexp.MustCompile(`^(0|[1-9]\d{0,8})(\.\d{1,2})?$`).MatchString(value) {
		return 0, ErrUnverified
	}
	parts := strings.Split(value, ".")
	whole, e := strconv.ParseInt(parts[0], 10, 64)
	if e != nil {
		return 0, ErrUnverified
	}
	fraction := int64(0)
	if len(parts) == 2 {
		fraction, _ = strconv.ParseInt((parts[1] + "0")[:2], 10, 64)
	}
	return whole*100 + fraction, nil
}
func (c *Client) Notification(p url.Values) (Result, error) {
	if p.Get("sign_type") != "RSA2" || !strings.EqualFold(p.Get("charset"), "utf-8") {
		return Result{}, ErrUnverified
	}
	for _, v := range p {
		if len(v) != 1 {
			return Result{}, ErrUnverified
		}
	}
	if e := verify(c.public, []byte(canonical(p, true)), p.Get("sign")); e != nil {
		return Result{}, e
	}
	amount, e := ParseAmount(p.Get("total_amount"))
	if e != nil {
		return Result{}, e
	}
	result := Result{OrderID: p.Get("out_trade_no"), TradeNo: p.Get("trade_no"), AppID: p.Get("app_id"), SellerID: p.Get("seller_id"), Status: p.Get("trade_status"), Amount: amount}
	if result.AppID != c.config.AppID || result.SellerID != c.config.SellerID {
		return Result{}, ErrUnverified
	}
	return result, nil
}
func (c *Client) Query(ctx context.Context, id string) (Result, error) {
	raw, e := c.invoke(ctx, "alipay.trade.query", map[string]string{"out_trade_no": TradeID(id)})
	if e != nil {
		return Result{}, e
	}
	var v struct {
		OrderID  string `json:"out_trade_no"`
		TradeNo  string `json:"trade_no"`
		Status   string `json:"trade_status"`
		Amount   string `json:"total_amount"`
		SellerID string `json:"seller_id"`
	}
	if json.Unmarshal(raw, &v) != nil {
		return Result{}, ErrUnverified
	}
	amount, e := ParseAmount(v.Amount)
	if e != nil || v.OrderID != TradeID(id) {
		return Result{}, ErrUnverified
	}
	// Query is signed by this merchant app. Some API versions omit seller_id.
	if v.SellerID != "" && v.SellerID != c.config.SellerID {
		return Result{}, ErrUnverified
	}
	return Result{OrderID: v.OrderID, TradeNo: v.TradeNo, AppID: c.config.AppID, SellerID: c.config.SellerID, Status: v.Status, Amount: amount}, nil
}

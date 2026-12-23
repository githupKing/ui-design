package transport

import (
	"net/http/httptest"
	"strings"
	"testing"
)

func TestAlipayFormRejectsDuplicatedAndOversizedInput(t *testing.T) {
	for _, body := range []string{"amount=99&amount=1", strings.Repeat("x", 65537), ""} {
		r := httptest.NewRequest("POST", "/notify", strings.NewReader(body))
		r.Header.Set("Content-Type", "application/x-www-form-urlencoded")
		if _, e := ParseAlipayForm(httptest.NewRecorder(), r); e == nil {
			t.Fatal("ambiguous or oversized form accepted")
		}
	}
	r := httptest.NewRequest("POST", "/notify", strings.NewReader("sign=hello%2Bworld&subject=%E8%AE%BE%E8%AE%A1"))
	r.Header.Set("Content-Type", "application/x-www-form-urlencoded;charset=utf-8")
	v, e := ParseAlipayForm(httptest.NewRecorder(), r)
	if e != nil || v.Get("sign") != "hello+world" || v.Get("subject") != "设计" {
		t.Fatal(v, e)
	}
}

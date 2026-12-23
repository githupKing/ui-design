package svc

import (
	"example.com/design-workbench/server/internal/payments"
	"testing"
)

func TestTestPlansDisabledWithRealPayment(t *testing.T) {
	s := &ServiceContext{}
	if s.TestPlansEnabled() {
		t.Fatal("enabled by default")
	}
	s.Config.TestSubscriptionsEnabled = true
	s.Config.Mode = "test"
	if !s.TestPlansEnabled() {
		t.Fatal("explicit preview setting ignored")
	}
	s.Config.Alipay.Enabled = true
	if s.TestPlansEnabled() {
		t.Fatal("real payment must disable test grants")
	}
	s.Config.Alipay.Enabled = false
	s.Alipay = &payments.Client{}
	if s.TestPlansEnabled() {
		t.Fatal("live gateway must disable test grants")
	}
	s.Alipay = nil
	s.Config.Mode = "pro"
	if s.TestPlansEnabled() {
		t.Fatal("production mode must disable test grants")
	}
}

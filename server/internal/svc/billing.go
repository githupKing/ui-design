package svc

import (
	"context"
	"example.com/design-workbench/server/internal/billingworker"
	"github.com/zeromicro/go-zero/core/logx"
	"time"
)

func (s *ServiceContext) TestPlansEnabled() bool {
	return s.Config.Mode == "test" && s.Config.TestSubscriptionsEnabled && !s.Config.Alipay.Enabled && s.Alipay == nil
}

func (s *ServiceContext) startBilling() {
	if s.Alipay == nil {
		return
	}
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan struct{})
	s.closeBilling = func() { cancel(); <-done }
	worker := billingworker.Worker{Store: s.Workbench, Gateway: s.Alipay}
	go func() {
		defer close(done)
		ticker := time.NewTicker(15 * time.Second)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				for i := 0; i < 20 && ctx.Err() == nil; i++ {
					worked, e := worker.RunOne(ctx)
					if e != nil {
						if ctx.Err() == nil {
							logx.Error("billing reconciliation unavailable; durable tasks retained")
						}
						break
					}
					if !worked {
						break
					}
				}
			}
		}
	}()
}

package svc

import (
	"context"
	"errors"
	"example.com/design-workbench/server/internal/mailpreview"
	"example.com/design-workbench/server/internal/model"
	"github.com/zeromicro/go-zero/core/logx"
	"gorm.io/gorm"
	"time"
)

func (s *ServiceContext) startMail() {
	if !s.Workbench.MailEnabled {
		return
	}
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan struct{})
	s.closeMail = func() { cancel(); <-done }
	go func() {
		defer close(done)
		timer := time.NewTicker(2 * time.Second)
		defer timer.Stop()
		lastPrune := time.Time{}
		for {
			select {
			case <-ctx.Done():
				return
			case <-timer.C:
				if time.Since(lastPrune) > time.Hour {
					mailpreview.Prune(s.Config.Mail.PreviewDirectory, time.Now())
					s.Postgres.DB.WithContext(ctx).Where("(sent_at IS NOT NULL OR attempts >= 5) AND created_at < ?", time.Now().Add(-7*24*time.Hour)).Delete(&model.MailJob{})
					s.Postgres.DB.WithContext(ctx).Where("expires_at < ?", time.Now().Add(-7*24*time.Hour)).Delete(&model.MailToken{})
					lastPrune = time.Now()
				}
				for i := 0; i < 20 && ctx.Err() == nil; i++ {
					job, err := s.Workbench.ClaimMail(ctx)
					if errors.Is(err, gorm.ErrRecordNotFound) {
						break
					}
					if err != nil {
						logx.Error("mail preview queue unavailable")
						break
					}
					message, err := s.Workbench.MailContent(ctx, job, s.Config.Auth.AccessSecret, s.Config.PublicBaseURL)
					if err == nil {
						err = mailpreview.Write(s.Config.Mail.PreviewDirectory, message.ID.String(), message.To, message.Subject, message.Body)
					}
					if finishErr := s.Workbench.FinishMail(ctx, job, err); finishErr != nil && ctx.Err() == nil {
						logx.Error("mail preview completion update failed")
					}
				}
			}
		}
	}()
}

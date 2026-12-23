package files

import (
	"context"
	"example.com/design-workbench/server/internal/domain"
	"example.com/design-workbench/server/internal/model"
	"example.com/design-workbench/server/internal/svc"
	"github.com/google/uuid"
	"time"
)

func verifyPassword(ctx context.Context, s *svc.ServiceContext, id uuid.UUID, password string) (model.User, error) {
	var user model.User
	if len(password) > 512 {
		return user, domain.AuthRequired()
	}
	if !s.AuthLimit.Allow("password:"+id.String(), 5, 15*time.Minute) {
		return user, &domain.Error{Status: 429, Code: "RATE_LIMITED", Message: "尝试次数过多，请稍后再试"}
	}
	select {
	case s.AuthSlots <- struct{}{}:
		defer func() { <-s.AuthSlots }()
	default:
		return user, domain.DependencyUnavailable(nil)
	}
	user, err := s.Workbench.User(ctx, id)
	if err != nil {
		return user, err
	}
	if !domain.CheckPassword(user.PasswordHash, password) {
		return user, &domain.Error{Status: 400, Code: "INVALID_PASSWORD", Message: "当前密码不正确"}
	}
	return user, nil
}

func hashNewPassword(s *svc.ServiceContext, password string) (string, error) {
	select {
	case s.AuthSlots <- struct{}{}:
		defer func() { <-s.AuthSlots }()
	default:
		return "", domain.DependencyUnavailable(nil)
	}
	return domain.HashPassword(password)
}

package auth

import (
	"example.com/design-workbench/server/internal/model"
	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"
	"github.com/golang-jwt/jwt/v4"
	"time"
)

func sessionResponse(s *svc.ServiceContext, user model.User, session model.AuthSession, refresh string) (*types.LoginResp, error) {
	now := time.Now().UTC()
	expires := now.Add(time.Duration(min(s.Config.Auth.AccessExpire, 900)) * time.Second)
	if expires.After(session.ExpiresAt) {
		expires = session.ExpiresAt
	}
	token, err := jwt.NewWithClaims(jwt.SigningMethodHS256, jwt.MapClaims{"uid": user.ID.String(), "sid": session.ID.String(), "iat": now.Unix(), "exp": expires.Unix()}).SignedString([]byte(s.Config.Auth.AccessSecret))
	if err != nil {
		return nil, err
	}
	return &types.LoginResp{AccessToken: token, ExpiresAt: expires.Format(time.RFC3339), RefreshToken: refresh, User: *userInfo(user)}, nil
}

func SessionResponse(s *svc.ServiceContext, user model.User, session model.AuthSession, refresh string) (*types.LoginResp, error) {
	return sessionResponse(s, user, session, refresh)
}

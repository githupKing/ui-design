package domain

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
)

type shareTokenKey struct{}

func NewShareToken() (string, []byte, error) {
	raw := make([]byte, 32)
	if _, err := rand.Read(raw); err != nil {
		return "", nil, err
	}
	token := base64.RawURLEncoding.EncodeToString(raw)
	hash := sha256.Sum256([]byte(token))
	return token, hash[:], nil
}
func ShareTokenHash(token string) ([]byte, bool) {
	raw, err := base64.RawURLEncoding.Strict().DecodeString(token)
	if err != nil || len(raw) != 32 || len(token) != 43 {
		return nil, false
	}
	hash := sha256.Sum256([]byte(token))
	return hash[:], true
}
func WithShareHash(ctx context.Context, hash []byte) context.Context {
	return context.WithValue(ctx, shareTokenKey{}, hash)
}
func ShareHash(ctx context.Context) []byte {
	hash, _ := ctx.Value(shareTokenKey{}).([]byte)
	return hash
}

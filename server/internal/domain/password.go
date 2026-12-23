package domain

import (
	"crypto/rand"
	"crypto/subtle"
	"encoding/base64"
	"golang.org/x/crypto/argon2"
	"strings"
)

// Fixed, bounded parameters keep malformed stored hashes from requesting arbitrary work.
const passwordPrefix = "$argon2id$v=19$m=65536,t=3,p=2$"

func HashPassword(password string) (string, error) {
	salt := make([]byte, 16)
	if _, err := rand.Read(salt); err != nil {
		return "", err
	}
	key := argon2.IDKey([]byte(password), salt, 3, 65536, 2, 32)
	return passwordPrefix + base64.RawStdEncoding.EncodeToString(salt) + "$" + base64.RawStdEncoding.EncodeToString(key), nil
}
func CheckPassword(hash, password string) bool {
	if !strings.HasPrefix(hash, passwordPrefix) {
		return false
	}
	parts := strings.Split(strings.TrimPrefix(hash, passwordPrefix), "$")
	if len(parts) != 2 {
		return false
	}
	salt, err := base64.RawStdEncoding.DecodeString(parts[0])
	if err != nil || len(salt) != 16 {
		return false
	}
	expected, err := base64.RawStdEncoding.DecodeString(parts[1])
	if err != nil || len(expected) != 32 {
		return false
	}
	actual := argon2.IDKey([]byte(password), salt, 3, 65536, 2, 32)
	return subtle.ConstantTimeCompare(actual, expected) == 1
}
func PasswordValid(password string) error {
	n := len([]rune(password))
	if n < 12 || n > 128 || len(password) > 512 {
		return Invalid("密码长度需为 12–128 个字符")
	}
	if strings.TrimSpace(password) == "" {
		return Invalid("密码不能全部为空格")
	}
	return nil
}

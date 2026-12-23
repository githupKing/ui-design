package auth

import (
	"example.com/design-workbench/server/internal/domain"
	"example.com/design-workbench/server/internal/model"
	"example.com/design-workbench/server/internal/types"
	"net/mail"
	"strings"
	"unicode/utf8"
)

// Unknown accounts still perform the same bounded Argon2 calculation.
const dummyPasswordHash = "$argon2id$v=19$m=65536,t=3,p=2$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"

func normalizeEmail(value string) (string, error) {
	email := strings.ToLower(strings.TrimSpace(value))
	address, err := mail.ParseAddress(email)
	if err != nil || address.Address != email || len(email) > 254 || !strings.Contains(email, "@") {
		return "", domain.Invalid("请输入有效邮箱")
	}
	return email, nil
}
func registration(req *types.RegisterReq) (string, string, error) {
	email, err := normalizeEmail(req.Email)
	if err != nil {
		return "", "", err
	}
	name := strings.TrimSpace(req.DisplayName)
	if !utf8.ValidString(name) || utf8.RuneCountInString(name) < 1 || utf8.RuneCountInString(name) > 80 {
		return "", "", domain.Invalid("昵称长度需为 1–80 个字符")
	}
	if err = domain.PasswordValid(req.Password); err != nil {
		return "", "", err
	}
	return email, name, nil
}
func userInfo(user model.User) *types.UserInfo {
	return &types.UserInfo{Id: user.ID.String(), Email: user.Email, DisplayName: user.DisplayName}
}
func invalidLogin() *domain.Error {
	return &domain.Error{Status: 401, Code: "INVALID_CREDENTIALS", Message: "邮箱或密码不正确，或账号已停用"}
}
func rateLimited() *domain.Error {
	return &domain.Error{Status: 429, Code: "RATE_LIMITED", Message: "尝试次数过多，请稍后再试"}
}

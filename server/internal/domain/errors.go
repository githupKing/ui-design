package domain

import "net/http"

type Error struct {
	Status  int
	Code    string
	Message string
	Details any
}

func (e *Error) Error() string { return e.Message }
func NotImplemented() *Error {
	return &Error{Status: http.StatusNotImplemented, Code: "NOT_IMPLEMENTED", Message: "该业务功能尚未实现"}
}
func InvalidRequest() *Error {
	return &Error{Status: http.StatusBadRequest, Code: "VALIDATION_FAILED", Message: "请求参数无效"}
}
func AuthRequired() *Error {
	return &Error{Status: http.StatusUnauthorized, Code: "AUTH_REQUIRED", Message: "请先登录"}
}
func ShareUnavailable() *Error {
	return &Error{Status: http.StatusNotFound, Code: "SHARE_UNAVAILABLE", Message: "分享链接不存在或不可访问"}
}
func SSOLoginUnavailable() *Error {
	return &Error{Status: http.StatusNotFound, Code: "SSO_LOGIN_UNAVAILABLE", Message: "企业登录尚未配置或启用，或企业登录 ID 无效。请先使用手机号登录，或联系组织管理员。"}
}
func SSOMetadataUnavailable() *Error {
	return &Error{Status: http.StatusNotFound, Code: "SSO_METADATA_UNAVAILABLE", Message: "企业登录元数据不存在或不可访问，请检查身份源 ID 或联系组织管理员。"}
}
func DependencyUnavailable(details any) *Error {
	return &Error{Status: http.StatusServiceUnavailable, Code: "DEPENDENCY_UNAVAILABLE", Message: "服务依赖尚未就绪", Details: details}
}
func NotFound() *Error {
	return &Error{Status: 404, Code: "NOT_FOUND", Message: "文件不存在或不可访问"}
}
func Invalid(message string) *Error {
	return &Error{Status: 400, Code: "VALIDATION_FAILED", Message: message}
}
func Conflict(version int64) *Error {
	return &Error{Status: 409, Code: "VERSION_CONFLICT", Message: "文件已有较新的保存版本，本地修改已保留", Details: map[string]int64{"currentVersion": version}}
}
func ReusedKey() *Error {
	return &Error{Status: 409, Code: "IDEMPOTENCY_KEY_REUSED", Message: "请求标识已用于不同内容"}
}

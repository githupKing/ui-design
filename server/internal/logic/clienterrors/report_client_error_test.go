package clienterrors

import (
	"context"
	"strings"
	"testing"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"
)

func TestClientErrorValidationAndURLSanitization(t *testing.T) {
	l := NewReportClientErrorLogic(context.Background(), &svc.ServiceContext{})
	if _, err := l.ReportClientError(&types.ClientErrorReq{Source: "runtime"}); err == nil {
		t.Fatal("empty message must be rejected")
	}
	long := strings.Repeat("x", 3000)
	if _, err := l.ReportClientError(&types.ClientErrorReq{Source: "runtime", Message: long}); err != nil {
		t.Fatalf("long message should be truncated, got %v", err)
	}
	if got := sanitizeClientURL("https://example.com/editor/file?token=secret#fragment"); got != "https://example.com/editor/file" {
		t.Fatalf("URL not sanitized: %q", got)
	}
	if got := trim(long, 10); len([]rune(got)) != 10 {
		t.Fatalf("trim length = %d", len([]rune(got)))
	}
}

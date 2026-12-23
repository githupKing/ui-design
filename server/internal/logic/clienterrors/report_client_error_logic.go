// Code scaffolded by goctl. Safe to edit.
package clienterrors

import (
	"context"
	"net/url"
	"strings"
	"unicode/utf8"

	"example.com/design-workbench/server/internal/domain"
	"example.com/design-workbench/server/internal/model"
	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/google/uuid"
	"github.com/zeromicro/go-zero/core/logx"
)

type ReportClientErrorLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewReportClientErrorLogic(ctx context.Context, svcCtx *svc.ServiceContext) *ReportClientErrorLogic {
	return &ReportClientErrorLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}

// ReportClientError accepts a bounded, anonymous client diagnostic. It is
// deliberately write-only: no design data, identity or token is required.
func (l *ReportClientErrorLogic) ReportClientError(req *types.ClientErrorReq) (resp *types.ClientErrorResp, err error) {
	source := trim(req.Source, 80)
	message := trim(req.Message, 2000)
	if source == "" || message == "" {
		return nil, domain.Invalid("错误上报缺少来源或信息")
	}
	stack := trim(req.Stack, 8000)
	target := sanitizeClientURL(req.Url)
	component := trim(req.ComponentStack, 8000)
	at := trim(req.At, 40)
	l.Errorf("client-error source=%q at=%q url=%q message=%q stack=%q component=%q", source, at, target, message, stack, component)
	if l.svcCtx.Workbench != nil {
		report := model.ClientErrorReport{ID: uuid.New(), Source: source, At: at, URL: target, Message: message, Stack: stack, ComponentStack: component}
		if e := l.svcCtx.Workbench.RecordClientError(l.ctx, report); e != nil {
			l.Errorf("client-error persist failed: %v", e)
		}
	}
	return &types.ClientErrorResp{Accepted: true}, nil
}

func trim(value string, limit int) string {
	value = strings.TrimSpace(value)
	if utf8.RuneCountInString(value) <= limit {
		return value
	}
	runes := []rune(value)
	return string(runes[:limit])
}

func sanitizeClientURL(value string) string {
	value = strings.TrimSpace(value)
	if value == "" {
		return ""
	}
	parsed, err := url.Parse(value)
	if err != nil {
		return trim(value, 2000)
	}
	parsed.User = nil
	parsed.RawQuery = ""
	parsed.Fragment = ""
	parsed.RawFragment = ""
	return trim(parsed.String(), 2000)
}

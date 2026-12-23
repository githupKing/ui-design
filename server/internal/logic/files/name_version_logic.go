// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"example.com/design-workbench/server/internal/domain"
	"github.com/zeromicro/go-zero/core/logx"
	"strings"
	"unicode/utf8"
)

type NameVersionLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewNameVersionLogic(ctx context.Context, svcCtx *svc.ServiceContext) *NameVersionLogic {
	return &NameVersionLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *NameVersionLogic) NameVersion(req *types.NameVersionReq) error {
	user, err := owner(l.ctx)
	if err != nil {
		return err
	}
	id, err := identifier(req.FileId)
	if err != nil {
		return err
	}
	label := strings.TrimSpace(req.Label)
	if req.Version < 1 || !utf8.ValidString(label) || utf8.RuneCountInString(label) > 120 {
		return domain.Invalid("版本名称无效")
	}
	return l.svcCtx.Workbench.NameVersion(l.ctx, user, id, req.Version, label)
}

// Code scaffolded by goctl. Safe to edit.
package files

import (
	"context"
	"time"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type AdminListClientErrorsLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewAdminListClientErrorsLogic(ctx context.Context, svcCtx *svc.ServiceContext) *AdminListClientErrorsLogic {
	return &AdminListClientErrorsLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *AdminListClientErrorsLogic) AdminListClientErrors(req *types.AdminClientErrorsReq) (resp *types.AdminClientErrorsResp, err error) {
	if _, e := owner(l.ctx); e != nil {
		return nil, e
	}
	items, e := l.svcCtx.Workbench.ClientErrors(l.ctx, req.Limit)
	if e != nil {
		return nil, e
	}
	resp = &types.AdminClientErrorsResp{Items: []types.AdminClientErrorInfo{}}
	for _, item := range items {
		resp.Items = append(resp.Items, types.AdminClientErrorInfo{Id: item.ID.String(), Source: item.Source, At: item.At, Url: item.URL, Message: item.Message, Stack: item.Stack, ComponentStack: item.ComponentStack, CreatedAt: item.CreatedAt.UTC().Format(time.RFC3339)})
	}
	return resp, nil
}

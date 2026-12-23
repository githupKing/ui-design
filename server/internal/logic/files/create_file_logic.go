// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"
	"github.com/google/uuid"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type CreateFileLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewCreateFileLogic(ctx context.Context, svcCtx *svc.ServiceContext) *CreateFileLogic {
	return &CreateFileLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *CreateFileLogic) CreateFile(req *types.CreateFileReq) (resp *types.FileInfo, err error) {
	id, err := owner(l.ctx)
	if err != nil {
		return nil, err
	}
	request, err := identifier(req.ClientRequestId)
	if err != nil {
		return nil, err
	}
	name, err := fileName(req.Name)
	if err != nil {
		return nil, err
	}
	team, err := optionalID(req.TeamId)
	if err != nil {
		return nil, err
	}
	teamID := uuid.Nil
	if team != nil {
		teamID = *team
	}
	file, err := l.svcCtx.Workbench.CreateFile(l.ctx, id, request, name, teamID)
	if err != nil {
		return nil, err
	}
	return info(file), nil
}

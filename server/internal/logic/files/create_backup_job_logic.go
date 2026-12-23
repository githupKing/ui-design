// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type CreateBackupJobLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewCreateBackupJobLogic(ctx context.Context, svcCtx *svc.ServiceContext) *CreateBackupJobLogic {
	return &CreateBackupJobLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *CreateBackupJobLogic) CreateBackupJob(req *types.CreateBackupJobReq) (resp *types.BackupJobInfo, err error) {
	id, e := owner(l.ctx)
	if e != nil {
		return nil, e
	}
	request, e := identifier(req.ClientRequestId)
	if e != nil {
		return nil, e
	}
	job, e := l.svcCtx.Workbench.CreateBackupJob(l.ctx, id, request, req.Kind, req.Target, req.PlanToken, req.Note, req.Confirmed)
	if e != nil {
		return nil, e
	}
	result := backupJobDTO(job)
	return &result, nil
}

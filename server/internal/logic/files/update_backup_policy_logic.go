// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type UpdateBackupPolicyLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewUpdateBackupPolicyLogic(ctx context.Context, svcCtx *svc.ServiceContext) *UpdateBackupPolicyLogic {
	return &UpdateBackupPolicyLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *UpdateBackupPolicyLogic) UpdateBackupPolicy(req *types.UpdateBackupPolicyReq) (resp *types.BackupPolicy, err error) {
	id, e := owner(l.ctx)
	if e != nil {
		return nil, e
	}
	policy, e := l.svcCtx.Workbench.UpdateBackupPolicy(l.ctx, id, req.Version, req.KeepDays, req.MinimumVerified, req.Note)
	if e != nil {
		return nil, e
	}
	result := backupPolicyDTO(policy)
	return &result, nil
}

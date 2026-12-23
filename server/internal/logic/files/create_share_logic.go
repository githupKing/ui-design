// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/model"
	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"example.com/design-workbench/server/internal/domain"
	"github.com/zeromicro/go-zero/core/logx"
	"strings"
	"time"
)

type CreateShareLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewCreateShareLogic(ctx context.Context, svcCtx *svc.ServiceContext) *CreateShareLogic {
	return &CreateShareLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *CreateShareLogic) CreateShare(req *types.CreateShareReq) (resp *types.CreateShareResp, err error) {
	id, err := owner(l.ctx)
	if err != nil {
		return nil, err
	}
	fileID, err := identifier(req.FileId)
	if err != nil {
		return nil, err
	}
	hours := req.ExpiresInHours
	if hours == 0 {
		hours = 168
	}
	if hours < 1 || hours > 720 {
		return nil, domain.Invalid("分享有效期需为 1 小时至 30 天")
	}
	token, hash, err := domain.NewShareToken()
	if err != nil {
		return nil, err
	}
	share, err := l.svcCtx.Workbench.CreateDesignLink(l.ctx, id, fileID, hash, time.Now().UTC().Add(time.Duration(hours)*time.Hour), model.ReleaseSpec{DisableCopy: req.DisableCopy, DisableDownload: req.DisableDownload, Version: req.ReleaseVersion, RootID: req.RootId, Note: req.Note, Validator: l.svcCtx.SceneValidator})
	if err != nil {
		return nil, err
	}
	return &types.CreateShareResp{Id: share.ID.String(), Url: strings.TrimRight(l.svcCtx.Config.PublicBaseURL, "/") + "/view/" + share.ID.String() + "#token=" + token, ExpiresAt: share.ExpiresAt.Format(time.RFC3339)}, nil
}

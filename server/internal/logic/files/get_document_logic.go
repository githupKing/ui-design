// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"github.com/zeromicro/go-zero/core/logx"
)

type GetDocumentLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewGetDocumentLogic(ctx context.Context, svcCtx *svc.ServiceContext) *GetDocumentLogic {
	return &GetDocumentLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *GetDocumentLogic) GetDocument(req *types.FileIdReq) (resp *types.DocumentResp, err error) {
	id, err := owner(l.ctx)
	if err != nil {
		return nil, err
	}
	fileID, err := identifier(req.FileId)
	if err != nil {
		return nil, err
	}
	file, err := l.svcCtx.Workbench.File(l.ctx, id, fileID)
	if err != nil {
		return nil, err
	}
	return document(file)
}

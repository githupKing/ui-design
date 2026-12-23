// Code scaffolded by goctl. Safe to edit.
// goctl 1.10.2
package files

import (
	"context"
	"example.com/design-workbench/server/internal/model"
	"strings"
	"unicode/utf8"

	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"

	"example.com/design-workbench/server/internal/domain"
	"github.com/zeromicro/go-zero/core/logx"
)

type ListFilesLogic struct {
	logx.Logger
	ctx    context.Context
	svcCtx *svc.ServiceContext
}

func NewListFilesLogic(ctx context.Context, svcCtx *svc.ServiceContext) *ListFilesLogic {
	return &ListFilesLogic{Logger: logx.WithContext(ctx), ctx: ctx, svcCtx: svcCtx}
}
func (l *ListFilesLogic) ListFiles(req *types.ListFilesReq) (resp *types.ListFilesResp, err error) {
	id, err := owner(l.ctx)
	if err != nil {
		return nil, err
	}
	if req.Page < 1 || req.Page > 1000 || req.PageSize < 1 || req.PageSize > 100 {
		return nil, domain.Invalid("分页范围无效")
	}
	search := strings.TrimSpace(req.Search)
	if !utf8.ValidString(search) || utf8.RuneCountInString(search) > 120 {
		return nil, domain.Invalid("搜索内容过长")
	}
	if _, err = optionalID(req.FolderId); err != nil {
		return nil, err
	}
	if _, err = optionalID(req.TeamId); err != nil {
		return nil, err
	}
	files, total, err := l.svcCtx.Workbench.Files(l.ctx, id, req.Page, req.PageSize, model.FileFilter{TeamID: req.TeamId, Search: search, FolderID: req.FolderId, Trash: req.Trash})
	if err != nil {
		return nil, err
	}
	items := make([]types.FileInfo, 0, len(files))
	for _, file := range files {
		items = append(items, *info(file))
	}
	return &types.ListFilesResp{Items: items, Total: total}, nil
}

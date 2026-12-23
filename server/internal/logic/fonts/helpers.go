package fonts

import (
	"context"
	"encoding/base64"
	"encoding/hex"
	"example.com/design-workbench/server/internal/domain"
	"example.com/design-workbench/server/internal/middleware"
	"example.com/design-workbench/server/internal/model"
	"example.com/design-workbench/server/internal/types"
	"github.com/google/uuid"
	"strings"
	"time"
	"unicode/utf8"
)

func owner(ctx context.Context) (uuid.UUID, error) {
	id, e := uuid.Parse(middleware.OwnerID(ctx))
	if e != nil {
		return id, domain.AuthRequired()
	}
	return id, nil
}
func identifier(value string) (uuid.UUID, error) {
	id, e := uuid.Parse(value)
	if e != nil {
		return id, domain.NotFound()
	}
	return id, nil
}
func catalog(items []model.TeamFont) *types.TeamFontsResp {
	resp := &types.TeamFontsResp{Items: []types.TeamFontInfo{}}
	for _, f := range items {
		resp.Items = append(resp.Items, types.TeamFontInfo{Id: f.ID.String(), Family: f.Family, Style: f.Style, Weight: f.Weight, SourceName: f.SourceName, Size: f.Size, Sha256: hex.EncodeToString(f.SHA256), Archived: f.ArchivedAt != nil, CreatedAt: f.CreatedAt.Format(time.RFC3339)})
	}
	return resp
}
func mediaIdentity(ctx context.Context, share string) (user, shareID uuid.UUID, err error) {
	if len(domain.ShareHash(ctx)) > 0 {
		shareID, err = identifier(share)
		return
	}
	user, err = owner(ctx)
	return
}
func (l *ListTeamFontsLogic) list(req *types.TeamIdReq) (*types.TeamFontsResp, error) {
	user, e := owner(l.ctx)
	if e != nil {
		return nil, e
	}
	team, e := identifier(req.TeamId)
	if e != nil {
		return nil, e
	}
	items, e := l.svcCtx.Workbench.TeamFonts(l.ctx, user, team)
	if e != nil {
		return nil, e
	}
	return catalog(items), nil
}
func (l *UploadTeamFontLogic) upload(req *types.UploadTeamFontReq) (*types.TeamFontsResp, error) {
	user, e := owner(l.ctx)
	if e != nil {
		return nil, e
	}
	team, e := identifier(req.TeamId)
	if e != nil {
		return nil, e
	}
	if e = l.svcCtx.Workbench.FontAdmin(l.ctx, user, team); e != nil {
		return nil, e
	}
	name := strings.TrimSpace(req.Name)
	if !utf8.ValidString(name) || len(name) == 0 || utf8.RuneCountInString(name) > 180 || strings.ContainsAny(name, "\x00\r\n/\\") {
		return nil, domain.Invalid("字体文件名无效")
	}
	if len(req.Data) > base64.StdEncoding.EncodedLen(domain.MaxFontBytes) {
		return nil, domain.Invalid("字体不能超过 20 MiB")
	}
	select {
	case l.svcCtx.ImageSlots <- struct{}{}:
		defer func() { <-l.svcCtx.ImageSlots }()
	default:
		return nil, domain.DependencyUnavailable(nil)
	}
	data, e := base64.StdEncoding.Strict().DecodeString(req.Data)
	if e != nil {
		return nil, domain.Invalid("字体数据无效")
	}
	faces, e := domain.ParseFontFaces(data)
	if e != nil {
		return nil, domain.Invalid(e.Error())
	}
	items, e := l.svcCtx.Workbench.SaveTeamFonts(l.ctx, user, team, name, faces)
	if e != nil {
		return nil, e
	}
	return catalog(items), nil
}
func (l *ArchiveTeamFontLogic) archive(req *types.ArchiveTeamFontReq) error {
	user, e := owner(l.ctx)
	if e != nil {
		return e
	}
	team, e := identifier(req.TeamId)
	if e != nil {
		return e
	}
	id, e := identifier(req.FontId)
	if e != nil {
		return e
	}
	return l.svcCtx.Workbench.ArchiveTeamFont(l.ctx, user, team, id, req.Archived)
}
func (l *ListFileFontsLogic) list(req *types.FileFontsReq) (*types.TeamFontsResp, error) {
	user, share, e := mediaIdentity(l.ctx, req.ShareId)
	if e != nil {
		return nil, e
	}
	file, e := identifier(req.FileId)
	if e != nil {
		return nil, e
	}
	items, e := l.svcCtx.Workbench.FileFonts(l.ctx, user, file, share, domain.ShareHash(l.ctx))
	if e != nil {
		return nil, e
	}
	return catalog(items), nil
}
func (l *ReadFontLogic) read(req *types.ReadFontReq) (*types.FontContentResp, error) {
	user, share, e := mediaIdentity(l.ctx, req.ShareId)
	if e != nil {
		return nil, e
	}
	file, e := identifier(req.FileId)
	if e != nil {
		return nil, e
	}
	id, e := identifier(req.FontId)
	if e != nil {
		return nil, e
	}
	font, e := l.svcCtx.Workbench.ReadFileFont(l.ctx, user, file, id, share, domain.ShareHash(l.ctx))
	if e != nil {
		return nil, e
	}
	return &types.FontContentResp{Data: base64.StdEncoding.EncodeToString(font.Data), Sha256: hex.EncodeToString(font.SHA256)}, nil
}

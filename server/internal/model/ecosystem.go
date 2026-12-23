package model

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"example.com/design-workbench/server/internal/domain"
	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
	"strings"
	"time"
	"unicode/utf8"
)

type DesignPlugin struct {
	ID, OwnerID              uuid.UUID
	OrganizationID           *uuid.UUID
	Name, Description, Scope string
	CurrentVersion           int64
	ReviewStatus             string
	ReviewNote               string
	ReviewedAt               *time.Time
	ReviewedBy               *uuid.UUID
	CreatedAt, UpdatedAt     time.Time
	InstalledVersion         int64  `gorm:"->;-:migration"`
	Author                   string `gorm:"->;-:migration"`
}
type PluginVersion struct {
	PluginID    uuid.UUID `gorm:"primaryKey"`
	Version     int64     `gorm:"primaryKey"`
	Source      string
	Permissions json.RawMessage `gorm:"type:jsonb"`
	ContentHash string
	Audience    string
	Withdrawn   bool
	CreatedAt   time.Time
}
type PluginAudit struct {
	ID        uuid.UUID `gorm:"type:uuid;primaryKey"`
	PluginID  uuid.UUID `gorm:"type:uuid"`
	ActorID   uuid.UUID `gorm:"type:uuid"`
	Action    string
	Version   int64
	CreatedAt time.Time
}

func (PluginAudit) TableName() string { return "plugin_audit_events" }

type PluginInstall struct {
	UserID, PluginID uuid.UUID `gorm:"primaryKey"`
	Version          int64
	CreatedAt        time.Time
}

func pluginAccess(db *gorm.DB, user, id uuid.UUID) (DesignPlugin, error) {
	var plugin DesignPlugin
	if _, e := activeUser(db, user); e != nil {
		return plugin, e
	}
	if e := db.First(&plugin, "id=? AND EXISTS(SELECT 1 FROM app_users u WHERE u.id=design_plugins.owner_id AND u.disabled_at IS NULL)", id).Error; e != nil {
		return plugin, domain.NotFound()
	}
	if plugin.OwnerID == user {
		return plugin, nil
	}
	if plugin.Scope == "public" {
		if plugin.ReviewStatus != "approved" {
			return plugin, domain.NotFound()
		}
		return plugin, nil
	}
	if plugin.Scope == "organization" && plugin.OrganizationID != nil {
		if _, e := orgAccess(db, user, *plugin.OrganizationID, false, false); e == nil {
			return plugin, nil
		}
	}
	return plugin, domain.NotFound()
}
func (r *Workbench) Plugins(ctx context.Context, user uuid.UUID, own, installed bool, search string, page int) ([]DesignPlugin, int64, error) {
	db := r.DB.WithContext(ctx)
	if _, e := activeUser(db, user); e != nil {
		return nil, 0, e
	}
	q := db.Model(&DesignPlugin{}).Where("EXISTS(SELECT 1 FROM app_users u WHERE u.id=design_plugins.owner_id AND u.disabled_at IS NULL)").Where("owner_id=? OR (scope='public' AND review_status='approved') OR (scope='organization' AND organization_id IN(SELECT id FROM organizations WHERE owner_id=? OR EXISTS(SELECT 1 FROM organization_members m WHERE m.organization_id=organizations.id AND m.user_id=? AND m.status='active')))", user, user, user)
	if own {
		q = q.Where("owner_id=?", user)
	}
	if installed {
		q = q.Where("EXISTS(SELECT 1 FROM plugin_installs i WHERE i.plugin_id=design_plugins.id AND i.user_id=?)", user)
	}
	if search != "" {
		q = q.Where("name ILIKE ?", "%"+escapeSearch(search)+"%")
	}
	var total int64
	if e := q.Count(&total).Error; e != nil {
		return nil, 0, e
	}
	items := []DesignPlugin{}
	e := q.Select("design_plugins.*, COALESCE((SELECT version FROM plugin_installs i WHERE i.plugin_id=design_plugins.id AND i.user_id=?),0) AS installed_version,(SELECT display_name FROM app_users WHERE id=owner_id) AS author", user).Order("updated_at DESC,id").Limit(30).Offset((max(1, page) - 1) * 30).Find(&items).Error
	return items, total, e
}
func (r *Workbench) AdminPlugins(ctx context.Context, status string, page, pageSize int) ([]DesignPlugin, int64, error) {
	db := r.DB.WithContext(ctx)
	q := db.Model(&DesignPlugin{}).Where("scope='public'")
	if status != "" {
		if status != "pending" && status != "approved" && status != "rejected" {
			return nil, 0, domain.Invalid("审核状态无效")
		}
		q = q.Where("review_status=?", status)
	}
	var total int64
	if e := q.Count(&total).Error; e != nil {
		return nil, 0, e
	}
	if pageSize <= 0 || pageSize > 100 {
		pageSize = 50
	}
	if page <= 0 {
		page = 1
	}
	items := []DesignPlugin{}
	e := q.Select("design_plugins.*, 0 AS installed_version, (SELECT display_name FROM app_users WHERE id=owner_id) AS author").Order("created_at DESC,id").Limit(pageSize).Offset((page - 1) * pageSize).Find(&items).Error
	return items, total, e
}

func (r *Workbench) AdminReviewPlugin(ctx context.Context, admin, id uuid.UUID, version int64, decision, note string) (DesignPlugin, error) {
	if decision != "approve" && decision != "reject" {
		return DesignPlugin{}, domain.Invalid("审核决定无效")
	}
	status := "approved"
	if decision == "reject" {
		status = "rejected"
	}
	var plugin DesignPlugin
	e := r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if e := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&plugin, "id=? AND scope='public'", id).Error; e != nil {
			return domain.NotFound()
		}
		if version != plugin.CurrentVersion || plugin.ReviewStatus != "pending" {
			return domain.Conflict(plugin.CurrentVersion)
		}
		if len([]rune(note)) > 1000 {
			return domain.Invalid("审核说明过长")
		}
		if decision == "approve" {
			result := tx.Model(&PluginVersion{}).Where("plugin_id=? AND version=?", id, version).Update("audience", "public")
			if result.Error != nil {
				return result.Error
			}
			if result.RowsAffected != 1 {
				return domain.NotFound()
			}
		}
		now := time.Now().UTC()
		if e := tx.Model(&DesignPlugin{}).Where("id=?", id).Updates(map[string]any{"review_status": status, "review_note": note, "reviewed_at": now, "reviewed_by": admin, "updated_at": now}).Error; e != nil {
			return e
		}
		plugin.ReviewStatus, plugin.ReviewNote, plugin.ReviewedAt, plugin.ReviewedBy = status, note, &now, &admin
		return tx.Create(&PluginAudit{ID: uuid.New(), PluginID: id, ActorID: admin, Action: decision, Version: plugin.CurrentVersion, CreatedAt: now}).Error
	})
	return plugin, e
}

// Keep legacy scripts small. Packaged plugins include the compiled UI and
// are versioned, reviewed and hashed together with their network declaration.
func validPluginSource(source string) bool {
	if len(source) == 0 || len(source) > 1024*1024 || !utf8.ValidString(source) {
		return false
	}
	const prefix = "// jiezhou-package:v1\n"
	if !strings.HasPrefix(source, prefix) {
		return len(source) <= 128*1024
	}
	var pkg struct {
		Target, Name, Main, UI, API string
		Origins                     []string
	}
	return json.Unmarshal([]byte(source[len(prefix):]), &pkg) == nil &&
		(pkg.Target == "mastergo" || pkg.Target == "figma") &&
		strings.TrimSpace(pkg.Main) != "" && strings.TrimSpace(pkg.Name) != "" && len(pkg.Origins) <= 12
}

func (r *Workbench) PublishPlugin(ctx context.Context, user uuid.UUID, p DesignPlugin, base int64, version PluginVersion, consent bool) (DesignPlugin, error) {
	if !validTeamName(p.Name) || !utf8.ValidString(p.Description) || len([]rune(p.Description)) > 2000 || !validPluginSource(version.Source) {
		return p, domain.Invalid("插件信息或格式无效，脚本最多 128 KB，插件包最多 1 MB")
	}
	if p.Scope != "private" && p.Scope != "organization" && p.Scope != "public" {
		return p, domain.Invalid("插件分发范围无效")
	}
	if p.Scope == "public" && !consent {
		return p, domain.Invalid("请确认向平台用户公开插件源码及说明")
	}
	permissions := []string{}
	if e := json.Unmarshal(version.Permissions, &permissions); e != nil || len(permissions) > 3 {
		return p, domain.Invalid("插件权限无效")
	}
	seen := map[string]bool{}
	for _, permission := range permissions {
		if seen[permission] || (permission != "selection.read" && permission != "document.read" && permission != "document.write") {
			return p, domain.Invalid("不支持的插件权限")
		}
		seen[permission] = true
	}
	if p.ID == uuid.Nil {
		return p, domain.InvalidRequest()
	}
	e := r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if e := lockAccount(tx, user); e != nil {
			return e
		}
		if p.Scope == "organization" {
			if p.OrganizationID == nil {
				return domain.Invalid("请选择分发组织")
			}
			if _, e := orgAccess(tx, user, *p.OrganizationID, true, true); e != nil {
				return e
			}
		} else {
			p.OrganizationID = nil
		}
		var old DesignPlugin
		e := tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&old, "id=?", p.ID).Error
		if e == nil {
			if old.OwnerID != user {
				return domain.NotFound()
			}
			if old.CurrentVersion != base {
				return domain.Conflict(old.CurrentVersion)
			}
		} else if errors.Is(e, gorm.ErrRecordNotFound) {
			if base != 0 {
				return domain.Conflict(0)
			}
			var count int64
			if e = tx.Model(&DesignPlugin{}).Where("owner_id=?", user).Count(&count).Error; e != nil {
				return e
			}
			if count >= 100 {
				return domain.Invalid("每个账号最多 100 个插件")
			}
		} else {
			return e
		}
		if base >= 100 {
			return domain.Invalid("插件最多保留 100 个发布版本，请创建新插件")
		}
		p.OwnerID = user
		p.CurrentVersion = base + 1
		p.UpdatedAt = time.Now().UTC()
		if p.Scope == "public" {
			p.ReviewStatus, p.ReviewNote, p.ReviewedAt, p.ReviewedBy = "pending", "", nil, nil
		} else {
			p.ReviewStatus, p.ReviewNote, p.ReviewedAt, p.ReviewedBy = "approved", "", nil, nil
		}
		if old.ID == uuid.Nil {
			e = tx.Create(&p).Error
		} else {
			e = tx.Model(&old).Updates(map[string]any{"name": p.Name, "description": p.Description, "scope": p.Scope, "organization_id": p.OrganizationID, "current_version": p.CurrentVersion, "updated_at": p.UpdatedAt, "review_status": p.ReviewStatus, "review_note": p.ReviewNote, "reviewed_at": nil, "reviewed_by": nil}).Error
		}
		if e != nil {
			return e
		}
		version.Audience = ""
		if p.Scope == "organization" {
			version.Audience = p.OrganizationID.String()
		}
		version.PluginID = p.ID
		version.Version = p.CurrentVersion
		sum := sha256.Sum256(append(append([]byte(version.Source), 0), version.Permissions...))
		version.ContentHash = hex.EncodeToString(sum[:])
		if e = tx.Create(&version).Error; e != nil {
			return e
		}
		return tx.Create(&PluginAudit{ID: uuid.New(), PluginID: p.ID, ActorID: user, Action: "publish", Version: p.CurrentVersion, CreatedAt: time.Now().UTC()}).Error
	})
	return p, e
}

// A public release must not grant access to earlier private, rejected or other-organization versions.
func visibleVersions(db *gorm.DB, p DesignPlugin, user uuid.UUID) *gorm.DB {
	q := db.Where("plugin_id=?", p.ID)
	if p.OwnerID == user {
		return q
	}
	if p.Scope == "organization" && p.OrganizationID != nil {
		return q.Where("audience=?", p.OrganizationID.String())
	}
	return q.Where("audience='public'")
}
func (r *Workbench) Plugin(ctx context.Context, user, id uuid.UUID, version int64) (DesignPlugin, PluginVersion, error) {
	db := r.DB.WithContext(ctx)
	p, e := pluginAccess(db, user, id)
	if e != nil {
		return p, PluginVersion{}, e
	}
	if version <= 0 {
		version = p.CurrentVersion
	}
	var v PluginVersion
	e = visibleVersions(db, p, user).First(&v, "version=?", version).Error
	if errors.Is(e, gorm.ErrRecordNotFound) {
		e = domain.NotFound()
	}
	if e == nil && v.Withdrawn {
		return p, v, domain.Invalid("插件版本已撤回")
	}
	return p, v, e
}
func (r *Workbench) PluginVersions(ctx context.Context, user, id uuid.UUID) ([]PluginVersion, error) {
	db := r.DB.WithContext(ctx)
	p, e := pluginAccess(db, user, id)
	if e != nil {
		return nil, e
	}
	var items []PluginVersion
	if e := visibleVersions(db, p, user).Order("version DESC").Find(&items).Error; e != nil {
		return nil, e
	}
	return items, nil
}
func (r *Workbench) WithdrawPluginVersion(ctx context.Context, user, id uuid.UUID, version int64) error {
	db := r.DB.WithContext(ctx)
	p, e := pluginAccess(db, user, id)
	if e != nil {
		return e
	}
	if p.OwnerID != user {
		return &domain.Error{Status: 403, Code: "FORBIDDEN", Message: "只有插件所有者可以撤回版本"}
	}
	if version <= 0 || version == p.CurrentVersion {
		return domain.Invalid("不能撤回当前版本，请先发布新版本")
	}
	var v PluginVersion
	if e = db.First(&v, "plugin_id=? AND version=?", id, version).Error; e != nil {
		return domain.NotFound()
	}
	if v.Withdrawn {
		return nil
	}
	if e = db.Model(&PluginVersion{}).Where("plugin_id=? AND version=?", id, version).Update("withdrawn", true).Error; e != nil {
		return e
	}
	return db.Create(&PluginAudit{ID: uuid.New(), PluginID: id, ActorID: user, Action: "withdraw", Version: version, CreatedAt: time.Now().UTC()}).Error
}
func (r *Workbench) PluginAudit(ctx context.Context, user, id uuid.UUID) ([]PluginAudit, error) {
	db := r.DB.WithContext(ctx)
	p, e := pluginAccess(db, user, id)
	if e != nil {
		return nil, e
	}
	if p.OwnerID != user {
		return nil, &domain.Error{Status: 403, Code: "FORBIDDEN", Message: "只有插件所有者可以查看审计记录"}
	}
	var events []PluginAudit
	e = db.Where("plugin_id=?", id).Order("created_at DESC").Limit(100).Find(&events).Error
	return events, e
}

func (r *Workbench) InstallPlugin(ctx context.Context, user, id uuid.UUID, version int64, hash string) error {
	return r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		p, e := pluginAccess(tx.Clauses(clause.Locking{Strength: "SHARE"}).Session(&gorm.Session{}), user, id)
		if e != nil {
			return e
		}
		var v PluginVersion
		if e = visibleVersions(tx.Clauses(clause.Locking{Strength: "SHARE"}), p, user).First(&v, "version=?", version).Error; e != nil {
			return domain.NotFound()
		}
		if v.Withdrawn {
			return domain.Invalid("插件版本已撤回，不能安装")
		}
		if hash != v.ContentHash {
			return domain.Invalid("插件版本已变化，请重新查看权限后安装")
		}
		if e = tx.Clauses(clause.OnConflict{Columns: []clause.Column{{Name: "user_id"}, {Name: "plugin_id"}}, DoUpdates: clause.Assignments(map[string]any{"version": version})}).Create(&PluginInstall{UserID: user, PluginID: id, Version: version}).Error; e != nil {
			return e
		}
		return tx.Create(&PluginAudit{ID: uuid.New(), PluginID: id, ActorID: user, Action: "install", Version: version, CreatedAt: time.Now().UTC()}).Error
	})
}
func (r *Workbench) UninstallPlugin(ctx context.Context, user, id uuid.UUID) error {
	return r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		if _, e := activeUser(tx, user); e != nil {
			return e
		}
		var install PluginInstall
		if e := tx.First(&install, "user_id=? AND plugin_id=?", user, id).Error; e != nil {
			if errors.Is(e, gorm.ErrRecordNotFound) {
				return nil
			}
			return e
		}
		if e := tx.Where("user_id=? AND plugin_id=?", user, id).Delete(&PluginInstall{}).Error; e != nil {
			return e
		}
		return tx.Create(&PluginAudit{ID: uuid.New(), PluginID: id, ActorID: user, Action: "uninstall", Version: install.Version, CreatedAt: time.Now().UTC()}).Error
	})
}

type CommunityResource struct {
	ReviewStatus, ReviewNote               string
	SubmissionID                           *uuid.UUID
	ReviewedAt                             *time.Time
	ReviewedBy                             *uuid.UUID
	ID, OwnerID, FileID                    uuid.UUID
	Title, Description, License, Thumbnail string
	Tags                                   json.RawMessage `gorm:"type:jsonb"`
	Version                                int64
	Scene                                  json.RawMessage `gorm:"type:jsonb"`
	Published                              bool
	CreatedAt, UpdatedAt                   time.Time
	Author                                 string `gorm:"->;-:migration"`
}

func sanitizeCommunityScene(raw json.RawMessage) (json.RawMessage, error) {
	var doc map[string]any
	if e := json.Unmarshal(raw, &doc); e != nil {
		return nil, e
	}

	clean := func(v map[string]any) {
		for _, key := range []string{"library", "developmentStatus", "developmentAssignee", "developmentDueDate", "developmentRevision"} {
			delete(v, key)
		}
	}
	for _, section := range []string{"nodes", "styles"} {
		if values, ok := doc[section].(map[string]any); ok {
			for _, value := range values {
				if v, ok := value.(map[string]any); ok {
					clean(v)
				}
			}
		}
	}
	if variables, ok := doc["variables"].(map[string]any); ok {
		for _, section := range []string{"items", "collections"} {
			if values, ok := variables[section].(map[string]any); ok {
				for _, value := range values {
					if v, ok := value.(map[string]any); ok {
						clean(v)
					}
				}
			}
		}
	}
	return json.Marshal(doc)
}
func (r *Workbench) PublishCommunity(ctx context.Context, user uuid.UUID, resource CommunityResource, base int64, consent bool) (CommunityResource, error) {
	if !validTeamName(resource.Title) || len([]rune(resource.Description)) > 2000 || !utf8.ValidString(resource.Description) || resource.ID == uuid.Nil {
		return resource, domain.Invalid("资源标题或说明无效")
	}
	if resource.License != "CC0-1.0" && resource.License != "CC-BY-4.0" && resource.License != "MIT" {
		return resource, domain.Invalid("请选择资源许可")
	}
	if resource.Published && !consent {
		return resource, domain.Invalid("请确认公开所有页面及图片，并拥有发布权限")
	}
	var tags []string
	if e := json.Unmarshal(resource.Tags, &tags); e != nil || len(tags) > 10 {
		return resource, domain.Invalid("最多添加 10 个标签")
	}
	for _, tag := range tags {
		if strings.TrimSpace(tag) == "" || len([]rune(tag)) > 24 {
			return resource, domain.Invalid("标签长度需要 1–24 个字符")
		}
	}
	e := r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		f, e := ownedFile(tx, user, resource.FileID, true)
		if e != nil {
			return e
		}
		if f.CurrentVersion != base {
			return domain.Conflict(f.CurrentVersion)
		}
		var old CommunityResource
		e = tx.First(&old, "id=? OR file_id=?", resource.ID, resource.FileID).Error
		if e == nil {
			if old.OwnerID != user || old.ID != resource.ID || old.FileID != resource.FileID {
				return domain.Invalid("此文件已有资源条目，请在我的发布中更新")
			}
		} else if !errors.Is(e, gorm.ErrRecordNotFound) {
			return e
		}
		resource.ReviewStatus = "draft"
		resource.ReviewNote = ""
		resource.SubmissionID = nil
		resource.ReviewedBy = nil
		resource.ReviewedAt = nil
		if resource.Published {
			sid := uuid.New()
			resource.SubmissionID = &sid
			resource.ReviewStatus = "pending"
		}
		resource.Published = false
		resource.OwnerID = user
		resource.Version = base
		resource.Thumbnail = f.Thumbnail
		resource.Scene, e = sanitizeCommunityScene(f.Scene)
		if e != nil {
			return e
		}
		resource.UpdatedAt = time.Now().UTC()
		if old.ID == uuid.Nil {
			return tx.Create(&resource).Error
		}
		return tx.Model(&old).Updates(map[string]any{"title": resource.Title, "description": resource.Description, "license": resource.License, "tags": resource.Tags, "version": base, "scene": resource.Scene, "thumbnail": resource.Thumbnail, "published": resource.Published, "review_status": resource.ReviewStatus, "submission_id": resource.SubmissionID, "review_note": "", "reviewed_by": nil, "reviewed_at": nil, "updated_at": resource.UpdatedAt}).Error
	})
	return resource, e
}
func communityVisible(db *gorm.DB, user uuid.UUID) *gorm.DB {
	return db.Where("(published=true OR owner_id=?) AND EXISTS(SELECT 1 FROM app_users u WHERE u.id=community_resources.owner_id AND u.disabled_at IS NULL) AND EXISTS(SELECT 1 FROM design_files f WHERE f.id=community_resources.file_id AND f.deleted_at IS NULL)", user)
}
func (r *Workbench) Community(ctx context.Context, user uuid.UUID, own bool, query string, page int) ([]CommunityResource, int64, error) {
	db := r.DB.WithContext(ctx)
	if _, e := activeUser(db, user); e != nil {
		return nil, 0, e
	}
	q := communityVisible(db.Model(&CommunityResource{}), user)
	if own {
		q = q.Where("owner_id=?", user)
	}
	if query != "" {
		q = q.Where("title ILIKE ? OR description ILIKE ? OR tags::text ILIKE ?", "%"+escapeSearch(query)+"%", "%"+escapeSearch(query)+"%", "%"+escapeSearch(query)+"%")
	}
	var total int64
	if e := q.Count(&total).Error; e != nil {
		return nil, 0, e
	}
	items := []CommunityResource{}
	e := q.Select("id,owner_id,file_id,review_status,review_note,submission_id,title,description,license,thumbnail,tags,version,published,created_at,updated_at,(SELECT display_name FROM app_users WHERE id=owner_id) AS author").Order("updated_at DESC,id").Limit(24).Offset((max(1, page) - 1) * 24).Find(&items).Error
	return items, total, e
}
func (r *Workbench) CommunityResource(ctx context.Context, user, id uuid.UUID) (CommunityResource, error) {
	db := r.DB.WithContext(ctx)
	var item CommunityResource
	if _, e := activeUser(db, user); e != nil {
		return item, e
	}
	e := communityVisible(db, user).Select("community_resources.*,(SELECT display_name FROM app_users WHERE id=owner_id) AS author").First(&item, "id=?", id).Error
	if errors.Is(e, gorm.ErrRecordNotFound) {
		e = domain.NotFound()
	}
	return item, e
}
func (r *Workbench) WithdrawCommunity(ctx context.Context, user, id uuid.UUID) error {
	if _, e := activeUser(r.DB.WithContext(ctx), user); e != nil {
		return e
	}
	result := r.DB.WithContext(ctx).Model(&CommunityResource{}).Where("id=? AND owner_id=?", id, user).Updates(map[string]any{"published": false, "review_status": "draft", "submission_id": nil, "review_note": "", "reviewed_at": nil, "reviewed_by": nil, "updated_at": time.Now().UTC()})
	if result.Error != nil {
		return result.Error
	}
	if result.RowsAffected != 1 {
		return domain.NotFound()
	}
	return nil
}
func communityAssetAccess(db *gorm.DB, user, fileID, assetID uuid.UUID) error {
	if _, e := activeUser(db, user); e != nil {
		return e
	}
	var item CommunityResource
	e := communityVisible(db, user).Where("file_id=? AND published=true", fileID).First(&item).Error
	if e != nil {
		return domain.NotFound()
	}
	var doc struct {
		Nodes map[string]struct {
			AssetID string `json:"assetId"`
		}
	}
	if e = json.Unmarshal(item.Scene, &doc); e != nil {
		return e
	}
	for _, node := range doc.Nodes {
		if node.AssetID == assetID.String() {
			return nil
		}
	}
	return domain.NotFound()
}

package model

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"example.com/design-workbench/server/internal/domain"
	"github.com/google/uuid"
	"gorm.io/gorm"
	"math"
	"strings"
	"time"
	"unicode/utf8"
)

type CommentThread struct {
	AreaWidth, AreaHeight float64 `json:",omitempty"`
	Proofread             bool    `json:",omitempty"`
	ID, FileID, AuthorID  uuid.UUID
	PageID, NodeID        string
	X, Y                  float64
	Resolved              bool
	CreatedAt, UpdatedAt  time.Time
	Messages              []FileComment `gorm:"-"`
}

func (CommentThread) TableName() string { return "comment_threads" }

type FileComment struct {
	ID, FileID, ThreadID, AuthorID uuid.UUID
	Content                        string
	Mentions                       json.RawMessage `gorm:"type:jsonb"`
	RequestHash                    []byte
	CreatedAt                      time.Time
	Author                         string `gorm:"->;-:migration"`
}

func (FileComment) TableName() string { return "file_comments" }

type CommentNotification struct {
	ID, UserID, CommentID uuid.UUID
	Kind                  string
	ReadAt                *time.Time
	CreatedAt             time.Time
}

func (CommentNotification) TableName() string { return "comment_notifications" }

type NotificationItem struct {
	NodeID, PageID                  string
	FromVersion, ToVersion          int64
	ID, FileID, ThreadID            uuid.UUID
	FileName, Author, Content, Kind string
	ReadAt                          *time.Time
	CreatedAt                       time.Time
}
type CommentInput struct {
	AreaWidth, AreaHeight float64 `json:",omitempty"`
	Proofread             bool    `json:",omitempty"`
	ID, ThreadID          uuid.UUID
	Content               string
	Mentions              []uuid.UUID
	PageID, NodeID        string
	X, Y                  float64
}

type CommentPin struct {
	AreaWidth, AreaHeight float64 `json:",omitempty"`
	Proofread             bool    `json:",omitempty"`
	ID                    uuid.UUID
	PageID, NodeID        string
	X, Y                  float64
	Count                 int64
}

// Pins are bounded by the file's 1000-thread limit and omit message bodies.
func (r *Workbench) CommentPins(ctx context.Context, user, fileID uuid.UUID) ([]CommentPin, error) {
	db := r.DB.WithContext(ctx)
	if _, err := accessibleFile(db, user, fileID, false, false); err != nil {
		return nil, err
	}
	items := []CommentPin{}
	err := db.Table("comment_threads t").Select("t.id, t.page_id, t.node_id, t.x, t.y, t.area_width,t.area_height,t.proofread, COUNT(c.id) AS count").Joins("JOIN file_comments c ON c.thread_id = t.id AND c.file_id = t.file_id").Where("t.file_id = ? AND NOT t.resolved", fileID).Group("t.id").Order("t.created_at, t.id").Limit(1000).Scan(&items).Error
	return items, err
}

func (r *Workbench) CommentThread(ctx context.Context, user, fileID, threadID uuid.UUID) (CommentThread, error) {
	db := r.DB.WithContext(ctx)
	if _, err := accessibleFile(db, user, fileID, false, false); err != nil {
		return CommentThread{}, err
	}
	var thread CommentThread
	if err := db.Where("file_id = ? AND id = ?", fileID, threadID).First(&thread).Error; err != nil {
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return thread, domain.NotFound()
		}
		return thread, err
	}
	thread.Messages = []FileComment{}
	err := db.Table("file_comments c").Select("c.*, u.display_name AS author").Joins("JOIN app_users u ON u.id = c.author_id").Where("c.thread_id = ? AND c.file_id = ?", threadID, fileID).Order("c.created_at, c.id").Find(&thread.Messages).Error
	return thread, err
}

func (r *Workbench) Comments(ctx context.Context, user, fileID uuid.UUID, resolved bool, page int, proof ...bool) ([]CommentThread, int64, error) {
	db := r.DB.WithContext(ctx)
	if _, err := accessibleFile(db, user, fileID, false, false); err != nil {
		return nil, 0, err
	}
	q := db.Model(&CommentThread{}).Where("file_id = ? AND resolved = ?", fileID, resolved)
	if len(proof) > 0 {
		q = q.Where("proofread = ?", proof[0])
	}
	var count int64
	if err := q.Count(&count).Error; err != nil {
		return nil, 0, err
	}
	items := []CommentThread{}
	if err := q.Order("updated_at DESC, id").Limit(20).Offset((page - 1) * 20).Find(&items).Error; err != nil {
		return nil, 0, err
	}
	ids := []uuid.UUID{}
	index := map[uuid.UUID]int{}
	for i := range items {
		ids = append(ids, items[i].ID)
		index[items[i].ID] = i
		items[i].Messages = []FileComment{}
	}
	if len(ids) > 0 {
		messages := []FileComment{}
		if err := db.Table("file_comments c").Select("c.*, u.display_name AS author").Joins("JOIN app_users u ON u.id = c.author_id").Where("c.thread_id IN ?", ids).Order("c.created_at, c.id").Find(&messages).Error; err != nil {
			return nil, 0, err
		}
		for _, m := range messages {
			i := index[m.ThreadID]
			items[i].Messages = append(items[i].Messages, m)
		}
	}
	return items, count, nil
}
func (r *Workbench) AddComment(ctx context.Context, user, fileID uuid.UUID, in CommentInput) error {
	in.Content = strings.TrimSpace(in.Content)
	if in.AreaWidth != 0 || in.AreaHeight != 0 {
		if !(in.AreaWidth > 0 && in.AreaWidth <= 1e6 && in.AreaHeight > 0 && in.AreaHeight <= 1e6) || in.NodeID != "" || in.PageID == "" {
			return domain.Invalid("请在页面内重新框选校对区域")
		}
	}
	if in.ID == uuid.Nil || in.ThreadID == uuid.Nil || !utf8.ValidString(in.Content) || utf8.RuneCountInString(in.Content) < 1 || utf8.RuneCountInString(in.Content) > 2000 || len(in.Mentions) > 20 || math.IsNaN(in.X) || math.IsNaN(in.Y) || math.IsInf(in.X, 0) || math.IsInf(in.Y, 0) || math.Abs(in.X) > 1e7 || math.Abs(in.Y) > 1e7 {
		return domain.Invalid("评论内容或位置无效")
	}
	encoded, _ := json.Marshal(in)
	hash := sha256.Sum256(encoded)
	return r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		file, err := accessibleFile(tx, user, fileID, false, true)
		if err != nil {
			return err
		}
		var existing FileComment
		err = tx.First(&existing, "id = ?", in.ID).Error
		if err == nil {
			if existing.FileID != fileID || existing.AuthorID != user || !bytes.Equal(existing.RequestHash, hash[:]) {
				return domain.ReusedKey()
			}
			return nil
		}
		if !errors.Is(err, gorm.ErrRecordNotFound) {
			return err
		}
		var recent int64
		if err = tx.Model(&FileComment{}).Where("author_id = ? AND created_at > ?", user, time.Now().Add(-time.Minute)).Count(&recent).Error; err != nil {
			return err
		}
		if recent >= 30 {
			return &domain.Error{Status: 429, Code: "RATE_LIMITED", Message: "评论发送过快，请稍后再试"}
		}
		var thread CommentThread
		err = tx.First(&thread, "id = ?", in.ThreadID).Error
		if errors.Is(err, gorm.ErrRecordNotFound) {
			var count int64
			if err = tx.Model(&CommentThread{}).Where("file_id = ?", fileID).Count(&count).Error; err != nil {
				return err
			}
			if count >= 1000 {
				return domain.Invalid("每个文件最多 1000 条评论话题")
			}
			var scene struct {
				Pages []struct {
					ID string `json:"id"`
				}
				Nodes map[string]struct {
					ParentID string `json:"parentId"`
				}
			}
			if err = json.Unmarshal(file.Scene, &scene); err != nil {
				return err
			}
			valid := false
			for _, p := range scene.Pages {
				if p.ID == in.PageID {
					valid = true
				}
			}
			if !valid {
				return domain.Invalid("评论页面已不存在")
			}
			if in.NodeID != "" {
				id := in.NodeID
				for depth := 0; id != "" && depth < 40; depth++ {
					n, ok := scene.Nodes[id]
					if !ok {
						return domain.Invalid("评论图层已不存在")
					}
					id = n.ParentID
					if id == in.PageID {
						break
					}
				}
				if id != in.PageID {
					return domain.Invalid("评论图层不属于该页面")
				}
			}
			thread = CommentThread{ID: in.ThreadID, FileID: fileID, AuthorID: user, PageID: in.PageID, NodeID: in.NodeID, X: in.X, Y: in.Y, AreaWidth: in.AreaWidth, AreaHeight: in.AreaHeight, Proofread: in.Proofread, CreatedAt: time.Now().UTC(), UpdatedAt: time.Now().UTC()}
			if err = tx.Create(&thread).Error; err != nil {
				return err
			}
		} else if err != nil {
			return err
		} else if thread.FileID != fileID {
			return domain.NotFound()
		}
		if thread.Resolved {
			return domain.Invalid("请先重新打开已解决的话题")
		}
		var count int64
		if err = tx.Model(&FileComment{}).Where("thread_id = ?", thread.ID).Count(&count).Error; err != nil {
			return err
		}
		if count >= 100 {
			return domain.Invalid("每个话题最多 100 条回复")
		}
		allowed := map[uuid.UUID]bool{file.OwnerID: true}
		members := []FileMember{}
		if err = tx.Where("file_id = ?", fileID).Find(&members).Error; err != nil {
			return err
		}
		for _, m := range members {
			allowed[m.UserID] = true
		}
		if file.TeamID != nil {
			allowed = map[uuid.UUID]bool{file.OwnerID: true}
			var teamMembers []TeamMember
			if e := tx.Where("team_id = ?", *file.TeamID).Find(&teamMembers).Error; e != nil {
				return e
			}
			for _, m := range teamMembers {
				allowed[m.UserID] = true
			}
		}
		recipients := map[uuid.UUID]string{}
		if allowed[thread.AuthorID] && thread.AuthorID != user {
			recipients[thread.AuthorID] = "reply"
		}
		for _, id := range in.Mentions {
			if !allowed[id] {
				return domain.Invalid("只能提及该文件的现有成员")
			}
			if id != user {
				recipients[id] = "mention"
			}
		}
		mentions := in.Mentions
		if mentions == nil {
			mentions = []uuid.UUID{}
		}
		raw, _ := json.Marshal(mentions)
		comment := FileComment{ID: in.ID, FileID: fileID, ThreadID: thread.ID, AuthorID: user, Content: in.Content, Mentions: raw, RequestHash: hash[:], CreatedAt: time.Now().UTC()}
		if err = tx.Create(&comment).Error; err != nil {
			return err
		}
		if err = tx.Model(&CommentThread{}).Where("id = ?", thread.ID).Update("updated_at", comment.CreatedAt).Error; err != nil {
			return err
		}
		for target, kind := range recipients {
			if r.MailEnabled {
				if err = enqueueCommentEmail(tx, target, comment.ID); err != nil {
					return err
				}
			}
			if err = tx.Create(&CommentNotification{ID: uuid.New(), UserID: target, CommentID: comment.ID, Kind: kind, CreatedAt: comment.CreatedAt}).Error; err != nil {
				return err
			}
		}
		return nil
	})
}
func (r *Workbench) ResolveComment(ctx context.Context, user, fileID, threadID uuid.UUID, resolved bool) error {
	return r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		file, err := accessibleFile(tx, user, fileID, false, true)
		if err != nil {
			return err
		}
		var thread CommentThread
		if err = tx.First(&thread, "id = ? AND file_id = ?", threadID, fileID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return domain.NotFound()
			}
			return err
		}
		if file.Role == "viewer" && thread.AuthorID != user {
			return domain.Invalid("只能解决自己的评论话题")
		}
		return tx.Model(&thread).Updates(map[string]any{"resolved": resolved, "updated_at": time.Now().UTC()}).Error
	})
}
func (r *Workbench) DeleteComment(ctx context.Context, user, fileID, commentID uuid.UUID) error {
	return r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		file, err := accessibleFile(tx, user, fileID, false, true)
		if err != nil {
			return err
		}
		var comment FileComment
		if err = tx.First(&comment, "id = ? AND file_id = ?", commentID, fileID).Error; err != nil {
			if errors.Is(err, gorm.ErrRecordNotFound) {
				return nil
			}
			return err
		}
		if file.OwnerID != user && comment.AuthorID != user {
			return domain.Invalid("只能删除自己的评论")
		}
		if err = tx.Delete(&comment).Error; err != nil {
			return err
		}
		var count int64
		if err = tx.Model(&FileComment{}).Where("thread_id = ?", comment.ThreadID).Count(&count).Error; err != nil {
			return err
		}
		if count == 0 {
			return tx.Delete(&CommentThread{}, "id = ?", comment.ThreadID).Error
		}
		return nil
	})
}
func notificationQuery(db *gorm.DB, user uuid.UUID) *gorm.DB {
	return db.Table("comment_notifications n").Joins("JOIN file_comments c ON c.id = n.comment_id").Joins("JOIN design_files f ON f.id = c.file_id AND f.deleted_at IS NULL").Joins("JOIN app_users o ON o.id = f.owner_id AND o.disabled_at IS NULL").Joins("JOIN app_users a ON a.id = c.author_id").Where("n.user_id = ? AND (f.owner_id = ? OR (f.team_id IS NULL AND EXISTS (SELECT 1 FROM file_members m WHERE m.file_id = f.id AND m.user_id = ?)) OR EXISTS (SELECT 1 FROM team_members m WHERE m.team_id=f.team_id AND m.user_id=?))", user, user, user, user)
}
func notificationRows(db *gorm.DB, user uuid.UUID) *gorm.DB {
	comments := notificationQuery(db, user).Select("n.id,c.file_id,c.thread_id,f.name AS file_name,a.display_name AS author,c.content,n.kind,n.read_at,n.created_at,'' AS node_id,'' AS page_id,0::bigint AS from_version,0::bigint AS to_version")
	designs := db.Table("design_notifications n").Select("n.id,n.file_id,'00000000-0000-0000-0000-000000000000'::uuid AS thread_id,f.name AS file_name,COALESCE(a.display_name,'原作者') AS author,n.content,n.kind,n.read_at,n.created_at,n.node_id,n.page_id,n.from_version,n.to_version").Joins("JOIN design_files f ON f.id=n.file_id AND f.deleted_at IS NULL").Joins("JOIN app_users o ON o.id=f.owner_id AND o.disabled_at IS NULL").Joins("LEFT JOIN app_users a ON a.id=n.actor_id").Where("n.user_id=? AND (f.owner_id=? OR (f.team_id IS NULL AND EXISTS (SELECT 1 FROM file_members m WHERE m.file_id=f.id AND m.user_id=?)) OR EXISTS (SELECT 1 FROM team_members m WHERE m.team_id=f.team_id AND m.user_id=?))", user, user, user, user)
	return db.Table("(? UNION ALL ?) AS notices", comments, designs)
}
func (r *Workbench) Notifications(ctx context.Context, user uuid.UUID, page int) ([]NotificationItem, int64, int64, error) {
	db := r.DB.WithContext(ctx)
	if _, err := activeUser(db, user); err != nil {
		return nil, 0, 0, err
	}
	var total, unread int64
	if err := notificationRows(db, user).Count(&total).Error; err != nil {
		return nil, 0, 0, err
	}
	if err := notificationRows(db, user).Where("read_at IS NULL").Count(&unread).Error; err != nil {
		return nil, 0, 0, err
	}
	items := []NotificationItem{}
	err := notificationRows(db, user).Order("created_at DESC,id").Limit(20).Offset((page - 1) * 20).Scan(&items).Error
	return items, total, unread, err
}
func (r *Workbench) ReadNotifications(ctx context.Context, user uuid.UUID, ids []uuid.UUID) error {
	db := r.DB.WithContext(ctx)
	if _, err := activeUser(db, user); err != nil {
		return err
	}
	if len(ids) > 100 {
		return domain.Invalid("一次最多处理 100 条通知")
	}
	return db.Transaction(func(tx *gorm.DB) error {
		now := time.Now().UTC()
		if err := tx.Model(&CommentNotification{}).Where("user_id=? AND id IN ? AND read_at IS NULL", user, ids).Update("read_at", now).Error; err != nil {
			return err
		}
		return tx.Model(&DesignNotification{}).Where("user_id=? AND id IN ? AND read_at IS NULL", user, ids).Update("read_at", now).Error
	})
}

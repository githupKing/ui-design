package model

import (
	"context"
	"encoding/json"
	"errors"
	"regexp"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"example.com/design-workbench/server/internal/domain"
	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type OperationsSnapshot struct {
	ID          int
	CollectedAt time.Time
	Report      json.RawMessage
}
type OperationsAlert struct {
	ID                            uuid.UUID
	Code, Severity, Title, Detail string
	OpenedAt, LastSeenAt          time.Time
	ResolvedAt, AcknowledgedAt    *time.Time
	AcknowledgedUserID            *uuid.UUID
	AcknowledgedBy, Note          string
}
type OperationsBackupPolicy struct {
	ID                        int
	Version                   int64
	KeepDays, MinimumVerified int
	UpdatedAt                 time.Time
	ActorName                 string
}
type OperationsBackupJob struct {
	ID                                    uuid.UUID
	ActorID                               *uuid.UUID
	ActorName                             string
	ClientRequestID                       uuid.UUID
	Kind, Target, PlanToken, Note, Status string
	CreatedAt                             time.Time
	StartedAt, FinishedAt                 *time.Time
	ErrorCode, Result                     string
}
type OperationsSummary struct {
	Unacknowledged, Active int64
	Stale                  bool
}
type OperationsDashboard struct {
	Snapshot   OperationsSnapshot
	Summary    OperationsSummary
	Alerts     []OperationsAlert
	AlertTotal int64
	Jobs       []OperationsBackupJob
	Policy     OperationsBackupPolicy
}

func (r *Workbench) operationsOperator(db *gorm.DB, actor uuid.UUID) (User, error) {
	u, e := activeUser(db, actor)
	if e != nil {
		return u, e
	}
	if !r.CanManageBilling(actor) {
		return u, &domain.Error{Status: 403, Code: "ADMIN_REQUIRED", Message: "当前账号没有运行监控与备份管理权限"}
	}
	return u, nil
}
func operationsNote(note string) (string, error) {
	note = strings.TrimSpace(note)
	if !utf8.ValidString(note) || utf8.RuneCountInString(note) < 5 || utf8.RuneCountInString(note) > 500 || strings.IndexFunc(note, func(c rune) bool { return unicode.IsControl(c) && c != '\n' && c != '\t' }) >= 0 {
		return "", domain.Invalid("处理说明需为 5–500 个字符")
	}
	return note, nil
}
func staleSnapshot(s OperationsSnapshot) bool {
	age := time.Since(s.CollectedAt)
	return s.ID != 1 || age > 3*time.Minute || age < -time.Minute
}
func operationsSnapshot(db *gorm.DB) (OperationsSnapshot, error) {
	var s OperationsSnapshot
	e := db.First(&s, "id=1").Error
	if errors.Is(e, gorm.ErrRecordNotFound) {
		e = nil
	}
	return s, e
}
func operationsSummary(db *gorm.DB, s OperationsSnapshot) (OperationsSummary, error) {
	out := OperationsSummary{Stale: staleSnapshot(s)}
	e := db.Model(&OperationsAlert{}).Where("resolved_at IS NULL").Count(&out.Active).Error
	if e != nil {
		return out, e
	}
	e = db.Model(&OperationsAlert{}).Where("acknowledged_at IS NULL").Count(&out.Unacknowledged).Error
	return out, e
}
func (r *Workbench) MonitoringSummary(ctx context.Context, actor uuid.UUID) (OperationsSummary, error) {
	db := r.DB.WithContext(ctx)
	if _, e := r.operationsOperator(db, actor); e != nil {
		return OperationsSummary{}, e
	}
	s, e := operationsSnapshot(db)
	if e != nil {
		return OperationsSummary{}, e
	}
	return operationsSummary(db, s)
}
func (r *Workbench) Monitoring(ctx context.Context, actor uuid.UUID, page int, status string) (OperationsDashboard, error) {
	out := OperationsDashboard{Alerts: []OperationsAlert{}, Jobs: []OperationsBackupJob{}}
	db := r.DB.WithContext(ctx)
	if _, e := r.operationsOperator(db, actor); e != nil {
		return out, e
	}
	if page < 1 || page > 1000 {
		return out, domain.Invalid("分页范围无效")
	}
	q := db.Model(&OperationsAlert{})
	switch status {
	case "active":
		q = q.Where("resolved_at IS NULL")
	case "unacknowledged":
		q = q.Where("acknowledged_at IS NULL")
	case "resolved":
		q = q.Where("resolved_at IS NOT NULL")
	case "all":
	default:
		return out, domain.Invalid("告警筛选无效")
	}
	var e error
	if out.Snapshot, e = operationsSnapshot(db); e != nil {
		return out, e
	}
	if out.Summary, e = operationsSummary(db, out.Snapshot); e != nil {
		return out, e
	}
	if e = q.Count(&out.AlertTotal).Error; e != nil {
		return out, e
	}
	if e = q.Order("opened_at DESC,id").Limit(20).Offset((page - 1) * 20).Find(&out.Alerts).Error; e != nil {
		return out, e
	}
	if e = db.Order("created_at DESC,id").Limit(30).Find(&out.Jobs).Error; e != nil {
		return out, e
	}
	e = db.First(&out.Policy, "id=1").Error
	return out, e
}
func (r *Workbench) AcknowledgeMonitoringAlert(ctx context.Context, actor, id uuid.UUID, note string) error {
	note, e := operationsNote(note)
	if e != nil {
		return e
	}
	return r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		u, e := r.operationsOperator(tx, actor)
		if e != nil {
			return e
		}
		var a OperationsAlert
		if e = tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&a, "id=?", id).Error; e != nil {
			if errors.Is(e, gorm.ErrRecordNotFound) {
				return domain.NotFound()
			}
			return e
		}
		// Acknowledging an incident never claims that the underlying service recovered.
		if a.AcknowledgedAt != nil {
			return nil
		}
		now := time.Now().UTC()
		if e = tx.Model(&a).Updates(map[string]any{"acknowledged_at": now, "acknowledged_user_id": actor, "acknowledged_by": u.DisplayName, "note": note}).Error; e != nil {
			return e
		}
		return monitoringAudit(tx, actor, "ops.alert_acknowledged", id.String(), map[string]any{"alertId": id, "note": note})
	})
}
func monitoringAudit(tx *gorm.DB, actor uuid.UUID, action, request string, metadata any) error {
	data, e := json.Marshal(metadata)
	if e != nil {
		return e
	}
	return tx.Create(&AuditEvent{ID: uuid.New(), ActorUserID: &actor, Action: action, RequestID: request, Metadata: data}).Error
}
func (r *Workbench) UpdateBackupPolicy(ctx context.Context, actor uuid.UUID, version int64, days, minimum int, note string) (OperationsBackupPolicy, error) {
	var p OperationsBackupPolicy
	note, e := operationsNote(note)
	if e != nil {
		return p, e
	}
	if version < 1 || days < 7 || days > 3650 || minimum < 3 || minimum > 365 {
		return p, domain.Invalid("保留天数需为 7–3650 天，至少保留 3–365 份已验证备份")
	}
	e = r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		u, e := r.operationsOperator(tx, actor)
		if e != nil {
			return e
		}
		if e = tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&p, "id=1").Error; e != nil {
			return e
		}
		if p.Version != version {
			return &domain.Error{Status: 409, Code: "POLICY_CHANGED", Message: "保留策略已更新，请刷新后重试"}
		}
		var active int64
		if e = tx.Model(&OperationsBackupJob{}).Where("status IN ('queued','running')").Count(&active).Error; e != nil {
			return e
		}
		if active > 0 {
			return &domain.Error{Status: 409, Code: "MAINTENANCE_BUSY", Message: "维护任务执行期间不能修改保留策略"}
		}
		before := p
		p.Version++
		p.KeepDays = days
		p.MinimumVerified = minimum
		p.ActorName = u.DisplayName
		p.UpdatedAt = time.Now().UTC()
		if e = tx.Save(&p).Error; e != nil {
			return e
		}
		return monitoringAudit(tx, actor, "ops.policy_updated", uuid.NewString(), map[string]any{"before": before, "after": p, "note": note})
	})
	return p, e
}
func (r *Workbench) CreateBackupJob(ctx context.Context, actor, request uuid.UUID, kind, target, plan, note string, confirmed bool) (OperationsBackupJob, error) {
	var job OperationsBackupJob
	note, e := operationsNote(note)
	if e != nil {
		return job, e
	}
	if request == uuid.Nil || !confirmed {
		return job, domain.Invalid("请确认操作并提供有效的请求号")
	}
	switch kind {
	case "backup":
		if target != "" || plan != "" {
			return job, domain.Invalid("备份请求参数无效")
		}
	case "verify":
		if !regexp.MustCompile(`^\d{8}T\d{6}Z-[a-f0-9]{6}$`).MatchString(target) || plan != "" {
			return job, domain.Invalid("请选择有效备份")
		}
	case "prune":
		if target != "" || !regexp.MustCompile(`^[a-f0-9]{64}$`).MatchString(plan) {
			return job, domain.Invalid("请先读取清理预览")
		}
	default:
		return job, domain.Invalid("不支持该维护操作")
	}
	e = r.DB.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		u, e := r.operationsOperator(tx, actor)
		if e != nil {
			return e
		}
		// One row serializes idempotency, policy edits and enqueue across administrators.
		var policy OperationsBackupPolicy
		if e = tx.Clauses(clause.Locking{Strength: "UPDATE"}).First(&policy, "id=1").Error; e != nil {
			return e
		}
		e = tx.Where("actor_id=? AND client_request_id=?", actor, request).First(&job).Error
		if e == nil {
			if job.Kind != kind || job.Target != target || job.PlanToken != plan || job.Note != note {
				return domain.ReusedKey()
			}
			return nil
		}
		if !errors.Is(e, gorm.ErrRecordNotFound) {
			return e
		}
		s, e := operationsSnapshot(tx)
		if e != nil {
			return e
		}
		if staleSnapshot(s) {
			return &domain.Error{Status: 409, Code: "MONITOR_STALE", Message: "服务器采集已过期，请先恢复维护服务"}
		}
		var report struct {
			RetentionPolicyVersion  int64  `json:"retentionPolicyVersion"`
			WorkerEnabled           bool   `json:"workerEnabled"`
			RetentionPlanToken      string `json:"retentionPlanToken"`
			RetentionCandidateCount int64  `json:"retentionCandidateCount"`
			Backups                 []struct {
				ID string `json:"id"`
			} `json:"backups"`
		}
		if e = json.Unmarshal(s.Report, &report); e != nil {
			return e
		}
		if !report.WorkerEnabled {
			return domain.Invalid("服务器维护执行器尚未就绪")
		}
		if kind == "verify" {
			found := false
			for _, b := range report.Backups {
				if b.ID == target {
					found = true
				}
			}
			if !found {
				return domain.NotFound()
			}
		}
		if kind == "prune" && (report.RetentionPolicyVersion != policy.Version || report.RetentionCandidateCount == 0 || report.RetentionPlanToken != plan) {
			return &domain.Error{Status: 409, Code: "RETENTION_CHANGED", Message: "清理预览已变化或没有候选备份，请刷新后重试"}
		}
		var active int64
		if e = tx.Model(&OperationsBackupJob{}).Where("status IN ('queued','running')").Count(&active).Error; e != nil {
			return e
		}
		if active > 0 {
			return &domain.Error{Status: 409, Code: "MAINTENANCE_BUSY", Message: "已有维护任务排队或执行，请等待完成"}
		}
		var recent int64
		if e = tx.Model(&OperationsBackupJob{}).Where("created_at>?", time.Now().Add(-time.Minute)).Count(&recent).Error; e != nil {
			return e
		}
		if recent > 0 {
			return &domain.Error{Status: 429, Code: "MAINTENANCE_RATE_LIMIT", Message: "请至少间隔一分钟再创建维护任务"}
		}
		job = OperationsBackupJob{ID: uuid.New(), ActorID: &actor, ActorName: u.DisplayName, ClientRequestID: request, Kind: kind, Target: target, PlanToken: plan, Note: note, Status: "queued", CreatedAt: time.Now().UTC()}
		if e = tx.Create(&job).Error; e != nil {
			return e
		}
		return monitoringAudit(tx, actor, "ops.maintenance_queued", request.String(), map[string]any{"jobId": job.ID, "kind": kind, "target": target, "planToken": plan, "note": note})
	})
	return job, e
}

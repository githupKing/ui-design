package model

import (
	"context"
	"encoding/json"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
)

func TestOperationsMonitoringIntegration(t *testing.T) {
	r, ids := depthDB(t)
	r.BillingAdmins = map[uuid.UUID]bool{ids[0]: true}
	ctx := context.Background()
	must := func(e error) {
		t.Helper()
		if e != nil {
			t.Fatal(e)
		}
	}
	deny := func(e error) {
		t.Helper()
		if e == nil {
			t.Fatal("unauthorized or invalid operation accepted")
		}
	}
	t.Cleanup(func() {
		r.DB.Exec("DELETE FROM operations_backup_jobs WHERE actor_id IN ?", ids)
		r.DB.Exec("DELETE FROM operations_alerts WHERE code='qa_monitoring'")
		r.DB.Exec("DELETE FROM operations_snapshots WHERE id=1")
		r.DB.Exec("UPDATE operations_backup_policies SET version=1,keep_days=30,minimum_verified=14 WHERE id=1")
	})
	report, _ := json.Marshal(map[string]any{"workerEnabled": true, "backups": []map[string]string{{"id": "20261203T000000Z-111111"}}, "retentionCandidateCount": 1, "retentionPlanToken": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"})
	must(r.DB.Create(&OperationsSnapshot{ID: 1, CollectedAt: time.Now().UTC(), Report: report}).Error)
	alert := OperationsAlert{ID: uuid.New(), Code: "qa_monitoring", Severity: "critical", Title: "API", Detail: "test only", OpenedAt: time.Now().UTC(), LastSeenAt: time.Now().UTC()}
	must(r.DB.Create(&alert).Error)
	_, e := r.Monitoring(ctx, ids[1], 1, "all")
	deny(e)
	_, e = r.MonitoringSummary(ctx, ids[1])
	deny(e)
	deny(r.AcknowledgeMonitoringAlert(ctx, ids[1], alert.ID, "ordinary user must fail"))
	data, e := r.Monitoring(ctx, ids[0], 1, "active")
	must(e)
	if data.Summary.Active != 1 || data.Summary.Unacknowledged != 1 || data.Summary.Stale {
		t.Fatal("initial incident summary mismatch")
	}
	must(r.AcknowledgeMonitoringAlert(ctx, ids[0], alert.ID, "operator investigating"))
	must(r.AcknowledgeMonitoringAlert(ctx, ids[0], alert.ID, "second click is idempotent"))
	data, e = r.Monitoring(ctx, ids[0], 1, "active")
	must(e)
	if data.Summary.Active != 1 || data.Summary.Unacknowledged != 0 || data.Alerts[0].Note != "operator investigating" {
		t.Fatal("acknowledgement changed recovery or duplicated action")
	}
	must(r.DB.Model(&alert).Update("resolved_at", time.Now().UTC()).Error)
	data, e = r.Monitoring(ctx, ids[0], 1, "resolved")
	must(e)
	if len(data.Alerts) != 1 || data.Summary.Active != 0 {
		t.Fatal("resolved history disappeared")
	}
	_, e = r.CreateBackupJob(ctx, ids[1], uuid.New(), "backup", "", "", "unauthorized backup", true)
	deny(e)
	_, e = r.CreateBackupJob(ctx, ids[0], uuid.New(), "verify", "../../etc/passwd", "", "path traversal request", true)
	deny(e)
	_, e = r.CreateBackupJob(ctx, ids[0], uuid.New(), "restore", "", "", "unsafe restore request", true)
	deny(e)
	request := uuid.New()
	var wg sync.WaitGroup
	results := make(chan OperationsBackupJob, 8)
	errs := make(chan error, 8)
	for i := 0; i < 8; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			job, e := r.CreateBackupJob(ctx, ids[0], request, "backup", "", "", "concurrent backup request", true)
			results <- job
			errs <- e
		}()
	}
	wg.Wait()
	close(results)
	close(errs)
	for e := range errs {
		must(e)
	}
	var job OperationsBackupJob
	for j := range results {
		if job.ID != uuid.Nil && job.ID != j.ID {
			t.Fatal("idempotent request created duplicate jobs")
		}
		job = j
	}
	_, e = r.CreateBackupJob(ctx, ids[0], request, "backup", "", "", "reused with different content", true)
	deny(e)
	_, e = r.CreateBackupJob(ctx, ids[0], uuid.New(), "backup", "", "", "another concurrent job", true)
	deny(e)
	_, e = r.UpdateBackupPolicy(ctx, ids[0], data.Policy.Version, 31, 14, "cannot change in flight")
	deny(e)
	must(r.DB.Model(&job).Updates(map[string]any{"status": "succeeded", "created_at": time.Now().Add(-2 * time.Minute)}).Error)
	_, e = r.UpdateBackupPolicy(ctx, ids[1], data.Policy.Version, 31, 14, "ordinary policy update")
	deny(e)
	p, e := r.UpdateBackupPolicy(ctx, ids[0], data.Policy.Version, 31, 14, "keep one extra day")
	must(e)
	if p.Version != data.Policy.Version+1 {
		t.Fatal("policy version did not advance")
	}
	_, e = r.UpdateBackupPolicy(ctx, ids[0], data.Policy.Version, 10, 3, "stale version change")
	deny(e)
	_, e = r.UpdateBackupPolicy(ctx, ids[0], p.Version, 1, 1, "unsafe short retention")
	deny(e)
	must(r.DB.Model(&OperationsSnapshot{}).Where("id=1").Update("collected_at", time.Now().Add(-4*time.Minute)).Error)
	_, e = r.CreateBackupJob(ctx, ids[0], uuid.New(), "backup", "", "", "stale monitoring blocks execution", true)
	deny(e)
	s, e := r.MonitoringSummary(ctx, ids[0])
	must(e)
	if !s.Stale {
		t.Fatal("stale collector presented as healthy")
	}
}

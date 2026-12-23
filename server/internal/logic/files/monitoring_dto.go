package files

import (
	"encoding/json"
	"example.com/design-workbench/server/internal/model"
	"example.com/design-workbench/server/internal/types"
)

func backupJobDTO(j model.OperationsBackupJob) types.BackupJobInfo {
	return types.BackupJobInfo{Id: j.ID.String(), Kind: j.Kind, Target: j.Target, Status: j.Status, ActorName: j.ActorName, Note: j.Note, CreatedAt: timeText(&j.CreatedAt), StartedAt: timeText(j.StartedAt), FinishedAt: timeText(j.FinishedAt), ErrorCode: j.ErrorCode, Result: j.Result}
}
func backupPolicyDTO(p model.OperationsBackupPolicy) types.BackupPolicy {
	return types.BackupPolicy{Version: p.Version, KeepDays: p.KeepDays, MinimumVerified: p.MinimumVerified, ActorName: p.ActorName, UpdatedAt: timeText(&p.UpdatedAt)}
}
func monitoringDTO(data model.OperationsDashboard) (*types.MonitoringResp, error) {
	out := &types.MonitoringResp{Summary: types.MonitoringSummary{Unacknowledged: data.Summary.Unacknowledged, Active: data.Summary.Active, Stale: data.Summary.Stale}, Alerts: []types.MonitorAlert{}, Jobs: []types.BackupJobInfo{}, AlertTotal: data.AlertTotal, Policy: backupPolicyDTO(data.Policy)}
	if len(data.Snapshot.Report) > 0 {
		if e := json.Unmarshal(data.Snapshot.Report, &out.Report); e != nil {
			return nil, e
		}
	}
	if out.Report.Checks == nil {
		out.Report.Checks = []types.MonitorCheck{}
	}
	if out.Report.Backups == nil {
		out.Report.Backups = []types.BackupInfo{}
	}
	for _, a := range data.Alerts {
		out.Alerts = append(out.Alerts, types.MonitorAlert{Id: a.ID.String(), Code: a.Code, Severity: a.Severity, Title: a.Title, Detail: a.Detail, OpenedAt: timeText(&a.OpenedAt), LastSeenAt: timeText(&a.LastSeenAt), ResolvedAt: timeText(a.ResolvedAt), AcknowledgedAt: timeText(a.AcknowledgedAt), AcknowledgedBy: a.AcknowledgedBy, Note: a.Note})
	}
	for _, j := range data.Jobs {
		out.Jobs = append(out.Jobs, backupJobDTO(j))
	}
	return out, nil
}

package files

import (
	"context"
	"encoding/json"
	"example.com/design-workbench/server/internal/domain"
	"example.com/design-workbench/server/internal/middleware"
	"example.com/design-workbench/server/internal/model"
	"example.com/design-workbench/server/internal/svc"
	"example.com/design-workbench/server/internal/types"
	"github.com/google/uuid"
	"strings"
	"time"
	"unicode/utf8"
)

func owner(ctx context.Context) (uuid.UUID, error) {
	id, err := uuid.Parse(middleware.OwnerID(ctx))
	if err != nil || id == uuid.Nil {
		return uuid.Nil, domain.AuthRequired()
	}
	return id, nil
}
func identifier(value string) (uuid.UUID, error) {
	id, err := uuid.Parse(value)
	if err != nil || id == uuid.Nil || id.String() != strings.ToLower(value) {
		return uuid.Nil, domain.Invalid("文件或请求标识无效")
	}
	return id, nil
}
func fileName(value string) (string, error) {
	name := strings.TrimSpace(value)
	if !utf8.ValidString(name) || utf8.RuneCountInString(name) < 1 || utf8.RuneCountInString(name) > 120 {
		return "", domain.Invalid("文件名称长度需为 1–120 个字符")
	}
	return name, nil
}
func info(f model.DesignFile) *types.FileInfo {
	role := f.Role
	if role == "" {
		role = "owner"
	}
	return &types.FileInfo{TeamId: uuidText(f.TeamID), FolderId: uuidText(f.FolderID), Thumbnail: f.Thumbnail, ThumbnailVersion: f.ThumbnailVersion, DeletedAt: timeText(f.DeletedAt), Role: role, Id: f.ID.String(), Name: f.Name, Version: f.CurrentVersion, UpdatedAt: f.UpdatedAt.UTC().Format(time.RFC3339Nano)}
}
func document(f model.DesignFile) (*types.DocumentResp, error) {
	var scene map[string]interface{}
	if err := json.Unmarshal(f.Scene, &scene); err != nil {
		return nil, err
	}
	role := f.Role
	if role == "" {
		role = "owner"
	}
	return &types.DocumentResp{Role: role, FileId: f.ID.String(), Name: f.Name, Version: f.CurrentVersion, Scene: scene, SavedAt: f.UpdatedAt.UTC().Format(time.RFC3339Nano)}, nil
}

func uuidText(id *uuid.UUID) string {
	if id == nil {
		return ""
	}
	return id.String()
}
func timeText(t *time.Time) string {
	if t == nil {
		return ""
	}
	return t.UTC().Format(time.RFC3339Nano)
}
func optionalID(value string) (*uuid.UUID, error) {
	if value == "" {
		return nil, nil
	}
	id, err := identifier(value)
	return &id, err
}
func folderInfo(f model.Folder) *types.FolderInfo {
	return &types.FolderInfo{Id: f.ID.String(), Name: f.Name, ParentId: uuidText(f.ParentID)}
}

func teamInfo(t model.Team) *types.TeamInfo {
	return &types.TeamInfo{OrganizationId: uuidText(t.OrganizationID), Id: t.ID.String(), Name: t.Name, Role: t.Role, OwnerId: t.OwnerID.String(), MemberCount: t.MemberCount}
}
func orderInfo(o model.PaymentOrder) *types.OrderInfo {
	info := &types.OrderInfo{Resolution: resolutionInfo(o.Resolution), Id: o.ID.String(), Plan: o.Plan, Amount: o.Amount, Status: o.Status, CreatedAt: o.CreatedAt.UTC().Format(time.RFC3339), ExpiresAt: o.ExpiresAt.UTC().Format(time.RFC3339), PaidAt: timeText(o.PaidAt)}
	if len(o.Refunds) > 0 {
		info.Refund = refundInfo(o.Refunds[0])
	}
	return info
}

func smsResponse(c model.SMSChallenge) *types.SendSmsResp {
	return &types.SendSmsResp{ChallengeId: c.ID.String(), ExpiresAt: c.ExpiresAt.Format(time.RFC3339), RetryAfterSeconds: 60}
}
func transferInfo(t model.TeamTransfer) *types.TeamTransferInfo {
	return &types.TeamTransferInfo{Id: t.ID.String(), TeamId: t.TeamID.String(), TeamName: t.TeamName, FromUserId: t.FromUserID.String(), FromName: t.FromName, ToUserId: t.ToUserID.String(), ToName: t.ToName, Status: t.Status, CreatedAt: t.CreatedAt.Format(time.RFC3339), ExpiresAt: t.ExpiresAt.Format(time.RFC3339), DecidedAt: timeText(t.DecidedAt)}
}
func resolutionInfo(r model.OrderResolution) types.OrderResolutionInfo {
	if r.OrderID == uuid.Nil {
		return types.OrderResolutionInfo{}
	}
	return types.OrderResolutionInfo{Action: r.Action, Note: r.Note, RefundReference: r.RefundReference, ActorName: r.ActorName, ResolvedAt: r.ResolvedAt.Format(time.RFC3339), GrantedPlan: r.GrantedPlan, GrantedExpiresAt: timeText(r.GrantedExpiresAt)}
}
func adminOrderInfo(v model.AdminOrderView, paymentEnabled bool) *types.AdminOrderInfo {
	expiry := ""
	if !v.Subscription.ExpiresAt.IsZero() {
		expiry = v.Subscription.ExpiresAt.Format(time.RFC3339)
	}
	trade := ""
	if v.Order.TradeNo != nil {
		trade = *v.Order.TradeNo
	}
	info := &types.AdminOrderInfo{Order: *orderInfo(v.Order), UserId: v.User.ID.String(), DisplayName: v.User.DisplayName, PhoneMasked: model.MaskedPhone(v.User.Phone), Email: v.User.Email, TradeNo: trade, CurrentPlan: v.Subscription.Plan, CurrentExpiresAt: expiry, Resolution: resolutionInfo(v.Order.Resolution), PaymentEnabled: paymentEnabled, Refunds: []types.RefundInfo{}, Jobs: []types.BillingJobInfo{}, JobRuns: []types.BillingJobRunInfo{}}
	for _, f := range v.Order.Refunds {
		info.Refunds = append(info.Refunds, refundInfo(f))
	}
	for _, j := range v.Jobs {
		refund := ""
		if j.RefundID != nil {
			refund = j.RefundID.String()
		}
		info.Jobs = append(info.Jobs, types.BillingJobInfo{Id: j.ID.String(), RefundId: refund, Kind: j.Kind, Status: j.Status, Attempts: j.Attempts, Failures: j.Failures, NextRunAt: j.NextRunAt.Format(time.RFC3339), LastOutcome: j.LastOutcome, LastError: j.LastError, UpdatedAt: j.UpdatedAt.Format(time.RFC3339)})
	}
	for _, run := range v.Runs {
		info.JobRuns = append(info.JobRuns, types.BillingJobRunInfo{Id: run.ID.String(), JobId: run.JobID.String(), Attempt: run.Attempt, Outcome: run.Outcome, ErrorCode: run.ErrorCode, StartedAt: run.StartedAt.Format(time.RFC3339), FinishedAt: run.FinishedAt.Format(time.RFC3339)})
	}
	return info
}
func refundInfo(f model.PaymentRefund) types.RefundInfo {
	if f.ID == uuid.Nil {
		return types.RefundInfo{}
	}
	return types.RefundInfo{Id: f.ID.String(), Status: f.Status, Amount: f.Amount, Reason: f.Reason, DecisionNote: f.DecisionNote, ActorName: f.ActorName, CreatedAt: f.CreatedAt.Format(time.RFC3339), DecidedAt: timeText(f.DecidedAt), CompletedAt: timeText(f.CompletedAt), LastError: f.LastError}
}
func paymentUnavailable() error {
	return &domain.Error{Status: 503, Code: "PAYMENT_UNAVAILABLE", Message: "支付宝收款尚未启用，请联系管理员配置"}
}

func accountIdentifier(account, email string) string {
	if strings.TrimSpace(account) != "" {
		return strings.TrimSpace(account)
	}
	return strings.TrimSpace(email)
}

func publishRealtime(ctx context.Context, svcCtx *svc.ServiceContext, fileID string) {
	if svcCtx != nil && svcCtx.RealtimeBus != nil && svcCtx.Workbench != nil {
		_ = svcCtx.RealtimeBus.Publish(ctx, svcCtx.Workbench.DB, fileID)
	}
}

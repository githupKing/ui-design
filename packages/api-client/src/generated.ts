// Generated from contracts/design.api by pnpm generate:api. Do not edit.

export interface PluginInfo {
  "id": string;
  "ownerId": string;
  "organizationId": string;
  "name": string;
  "description": string;
  "scope": string;
  "version": number;
  "installedVersion": number;
  "author": string;
  "reviewStatus"?: string;
  "reviewNote"?: string;
}

export interface CatalogReq {
  "own"?: boolean;
  "installed"?: boolean;
  "search"?: string;
  "page": number;
}

export interface PluginsResp {
  "items": Array<PluginInfo>;
  "total": number;
}

export interface PluginReq {
  "pluginId": string;
  "version": number;
}

export interface PluginDetailResp {
  "plugin": PluginInfo;
  "version": number;
  "source": string;
  "permissions": Array<string>;
  "hash": string;
}

export interface PluginVersionInfo {
  "version": number;
  "hash": string;
  "permissions": Array<string>;
  "createdAt": string;
  "withdrawn": boolean;
}

export interface PluginVersionPathReq {
  "pluginId": string;
  "version": number;
}

export interface PluginAuditEvent {
  "id": string;
  "action": string;
  "version": number;
  "actorId": string;
  "createdAt": string;
}

export interface PluginAuditResp {
  "items": Array<PluginAuditEvent>;
}

export interface PluginVersionsResp {
  "items": Array<PluginVersionInfo>;
}

export interface PublishPluginReq {
  "pluginId": string;
  "name": string;
  "description": string;
  "scope": string;
  "organizationId"?: string;
  "baseVersion": number;
  "source": string;
  "permissions": Array<string>;
  "consent"?: boolean;
}

export interface InstallPluginReq {
  "pluginId": string;
  "version": number;
  "hash": string;
}

export interface CommunityInfo {
  "reviewStatus"?: string;
  "reviewNote"?: string;
  "submissionId"?: string;
  "id": string;
  "ownerId": string;
  "fileId": string;
  "title": string;
  "description": string;
  "license": string;
  "thumbnail": string;
  "tags": Array<string>;
  "version": number;
  "published": boolean;
  "author": string;
}

export interface CommunityResp {
  "items": Array<CommunityInfo>;
  "total": number;
}

export interface CommunityReq {
  "resourceId": string;
}

export interface CommunityDetailResp {
  "resource": CommunityInfo;
  "scene": unknown;
}

export interface PublishCommunityReq {
  "resourceId": string;
  "fileId": string;
  "title": string;
  "description": string;
  "license": string;
  "tags": Array<string>;
  "baseVersion": number;
  "published": boolean;
  "consent"?: boolean;
}

export interface WebhookInfo {
  "id": string;
  "name": string;
  "url": string;
  "events": Array<string>;
  "enabled": boolean;
}

export interface WebhooksResp {
  "items": Array<WebhookInfo>;
}

export interface SaveWebhookReq {
  "organizationId": string;
  "webhookId": string;
  "name": string;
  "url": string;
  "events": Array<string>;
  "enabled": boolean;
  "rotateSecret"?: boolean;
}

export interface WebhookSecretResp {
  "secret": string;
}

export interface WebhookDeliveriesReq {
  "organizationId": string;
  "webhookId": string;
}

export interface WebhookDeliveryInfo {
  "id": string;
  "status": string;
  "attempts": number;
  "lastStatus": number;
  "createdAt": string;
}

export interface WebhookDeliveriesResp {
  "items": Array<WebhookDeliveryInfo>;
}

export interface RetryWebhookReq {
  "organizationId": string;
  "deliveryId": string;
}

export interface LibraryAudienceReq {
  "fileId": string;
  "enabled": boolean;
}

export interface LibraryAudienceResp {
  "organizationId": string;
  "organizationName": string;
  "enabled": boolean;
  "canManage": boolean;
}

export interface OrganizationInfo {
  "id": string;
  "ownerId": string;
  "name": string;
  "role": string;
  "memberCount": number;
}

export interface OrganizationsResp {
  "items": Array<OrganizationInfo>;
}

export interface CreateOrganizationReq {
  "name": string;
  "clientRequestId": string;
}

export interface OrganizationReq {
  "organizationId": string;
}

export interface RenameOrganizationReq {
  "organizationId": string;
  "name": string;
}

export interface OrgMemberInfo {
  "userId": string;
  "email": string;
  "displayName": string;
  "role": string;
  "status": string;
  "departmentId": string;
}

export interface OrgMembersResp {
  "items": Array<OrgMemberInfo>;
}

export interface UpdateOrgMemberReq {
  "organizationId": string;
  "account": string;
  "role": string;
  "status": string;
  "departmentId"?: string;
}

export interface OrgDepartmentInfo {
  "id": string;
  "parentId": string;
  "name": string;
}

export interface OrgDepartmentsResp {
  "items": Array<OrgDepartmentInfo>;
}

export interface SaveDepartmentReq {
  "organizationId": string;
  "departmentId": string;
  "name": string;
  "parentId"?: string;
}

export interface DeleteDepartmentReq {
  "organizationId": string;
  "departmentId": string;
}

export interface TeamOrganizationReq {
  "teamId": string;
  "organizationId": string;
}

export interface OrgAuditReq {
  "organizationId": string;
  "page": number;
}

export interface OrgAuditInfo {
  "id": string;
  "actorId": string;
  "action": string;
  "subject": string;
  "createdAt": string;
}

export interface OrgAuditResp {
  "items": Array<OrgAuditInfo>;
  "total": number;
}

export interface SSOProviderInfo {
  "id": string;
  "name": string;
  "kind": string;
  "enabled": boolean;
  "allowJit": boolean;
  "issuer": string;
  "clientId": string;
  "metadata": string;
  "hasSecret": boolean;
  "metadataUrl": string;
  "callbackUrl": string;
  "revision": number;
}

export interface SSOProvidersResp {
  "items": Array<SSOProviderInfo>;
}

export interface SaveSSOProviderReq {
  "organizationId": string;
  "providerId": string;
  "revision"?: number;
  "name": string;
  "kind": string;
  "enabled": boolean;
  "allowJit": boolean;
  "issuer"?: string;
  "clientId"?: string;
  "clientSecret"?: string;
  "metadata"?: string;
}

export interface SSOStartReq {
  "providerId": string;
  "challenge": string;
}

export interface SSOStartResp {
  "url": string;
}

export interface SSOCallbackReq {
  "providerId": string;
}

export interface SSOExchangeReq {
  "ticket": string;
  "verifier": string;
}

export interface LibraryInfo {
  "fileId": string;
  "name": string;
  "version": number;
  "notes": string;
  "componentCount": number;
  "gridCount": number;
  "styleCount": number;
  "variableCount": number;
  "publishedAt": string;
}

export interface LibraryResp {
  "library": LibraryInfo;
  "scene": unknown;
}

export interface PublishLibraryReq {
  "fileId": string;
  "baseVersion": number;
  "notes": string;
}

export interface LibraryHistoryReq {
  "fileId": string;
}

export interface LibraryHistoryResp {
  "items": Array<LibraryInfo>;
}

export interface ReadLibraryReq {
  "fileId": string;
  "version"?: number;
}

export interface CheckLibrariesReq {
  "fileIds": Array<string>;
}

export interface CheckLibrariesResp {
  "items": Array<LibraryInfo>;
}

export interface TeamFontInfo {
  "id": string;
  "family": string;
  "style": string;
  "weight": number;
  "sourceName": string;
  "size": number;
  "sha256": string;
  "archived": boolean;
  "createdAt": string;
}

export interface TeamFontsResp {
  "items": Array<TeamFontInfo>;
}

export interface UploadTeamFontReq {
  "teamId": string;
  "name": string;
  "data": string;
}

export interface ArchiveTeamFontReq {
  "teamId": string;
  "fontId": string;
  "archived": boolean;
}

export interface FileFontsReq {
  "fileId": string;
  "X-Share-Id"?: string;
}

export interface ReadFontReq {
  "fileId": string;
  "fontId": string;
  "X-Share-Id"?: string;
}

export interface FontContentResp {
  "data": string;
  "sha256": string;
}

export interface AdminAccessUser {
  "id": string;
  "application_id": string;
  "username": string;
  "name": string;
  "portal": string;
  "tenant_id": string;
  "console_type": string;
}

export interface AdminPluginListReq {
  "status"?: string;
  "page": number;
  "pageSize": number;
}

export interface AdminPluginListResp {
  "items": Array<PluginInfo>;
  "total": number;
}

export interface AdminCommunityReviewReq {
  "resourceId": string;
  "submissionId": string;
  "decision": string;
  "note"?: string;
}

export interface AdminReviewPluginReq {
  "version": number;
  "pluginId": string;
  "decision": string;
  "note"?: string;
}

export interface AdminClientErrorsReq {
  "limit": number;
}

export interface AdminClientErrorInfo {
  "id": string;
  "source": string;
  "at": string;
  "url": string;
  "message": string;
  "stack": string;
  "componentStack": string;
  "createdAt": string;
}

export interface AdminClientErrorsResp {
  "items": Array<AdminClientErrorInfo>;
}

export interface AdminAccessResp {
  "user": AdminAccessUser;
  "roles": Array<string>;
  "permission_codes": Array<string>;
  "super_admin": boolean;
  "access_version": number;
  "menus": Array<string>;
}

export interface SmsStatusResp {
  "mode": string;
}

export interface SendSmsReq {
  "phone": string;
}

export interface SendSmsResp {
  "challengeId": string;
  "expiresAt": string;
  "retryAfterSeconds": number;
}

export interface SmsLoginReq {
  "phone": string;
  "challengeId": string;
  "code": string;
}

export interface BindPhoneReq {
  "phone": string;
  "challengeId": string;
  "code": string;
  "password"?: string;
}

export interface PhoneStatusResp {
  "phoneMasked": string;
  "hasPassword": boolean;
  "hasEmail": boolean;
  "smsMode": string;
}

export interface ChangePhoneReq {
  "phone": string;
  "oldChallengeId": string;
  "oldCode": string;
  "newChallengeId": string;
  "newCode": string;
}

export interface CreateTeamTransferReq {
  "teamId": string;
  "recipientId": string;
  "clientRequestId": string;
}

export interface DecideTeamTransferReq {
  "transferId": string;
  "decision": string;
}

export interface TeamTransferInfo {
  "id": string;
  "teamId": string;
  "teamName": string;
  "fromUserId": string;
  "fromName": string;
  "toUserId": string;
  "toName": string;
  "status": string;
  "createdAt": string;
  "expiresAt": string;
  "decidedAt": string;
}

export interface TeamTransfersResp {
  "items": Array<TeamTransferInfo>;
}

export interface MonitorCheck {
  "code": string;
  "label": string;
  "status": string;
  "detail": string;
}

export interface BackupInfo {
  "id": string;
  "createdAt": string;
  "verifiedAt": string;
  "status": string;
  "bytes": number;
  "databaseSha256": string;
  "assetCount": number;
  "retentionCandidate": boolean;
}

export interface MonitorReport {
  "collectedAt": string;
  "release": string;
  "checks": Array<MonitorCheck>;
  "diskTotalBytes": number;
  "diskFreeBytes": number;
  "memoryTotalBytes": number;
  "memoryAvailableBytes": number;
  "billingQueued": number;
  "billingPaused": number;
  "billingOverdue": number;
  "smsFailures": number;
  "mailFailures": number;
  "backups": Array<BackupInfo>;
  "backupCount": number;
  "backupBytes": number;
  "latestVerifiedAt": string;
  "lastBackupStatus": string;
  "lastBackupAt": string;
  "retentionPolicyVersion": number;
  "retentionPlanToken": string;
  "retentionCandidateCount": number;
  "retentionCandidateBytes": number;
  "workerEnabled": boolean;
}

export interface MonitorAlert {
  "id": string;
  "code": string;
  "severity": string;
  "title": string;
  "detail": string;
  "openedAt": string;
  "lastSeenAt": string;
  "resolvedAt": string;
  "acknowledgedAt": string;
  "acknowledgedBy": string;
  "note": string;
}

export interface BackupJobInfo {
  "id": string;
  "kind": string;
  "target": string;
  "status": string;
  "actorName": string;
  "note": string;
  "createdAt": string;
  "startedAt": string;
  "finishedAt": string;
  "errorCode": string;
  "result": string;
}

export interface BackupPolicy {
  "version": number;
  "keepDays": number;
  "minimumVerified": number;
  "updatedAt": string;
  "actorName": string;
}

export interface MonitoringReq {
  "page": number;
  "status": string;
}

export interface MonitoringSummary {
  "unacknowledged": number;
  "active": number;
  "stale": boolean;
}

export interface MonitoringResp {
  "report": MonitorReport;
  "summary": MonitoringSummary;
  "alerts": Array<MonitorAlert>;
  "alertTotal": number;
  "jobs": Array<BackupJobInfo>;
  "policy": BackupPolicy;
}

export interface AcknowledgeAlertReq {
  "alertId": string;
  "note": string;
}

export interface CreateBackupJobReq {
  "kind": string;
  "target"?: string;
  "planToken"?: string;
  "confirmed": boolean;
  "note": string;
  "clientRequestId": string;
}

export interface UpdateBackupPolicyReq {
  "version": number;
  "keepDays": number;
  "minimumVerified": number;
  "note": string;
}

export interface OperationsAccessResp {
  "canManageBilling": boolean;
  "canManageOperations": boolean;
}

export interface AdminOrdersReq {
  "page": number;
  "pageSize": number;
  "status"?: string;
  "query"?: string;
}

export interface OrderResolutionInfo {
  "action": string;
  "note": string;
  "refundReference": string;
  "actorName": string;
  "resolvedAt": string;
  "grantedPlan": string;
  "grantedExpiresAt": string;
}

export interface AdminOrderInfo {
  "order": OrderInfo;
  "userId": string;
  "displayName": string;
  "phoneMasked": string;
  "email": string;
  "tradeNo": string;
  "currentPlan": string;
  "currentExpiresAt": string;
  "resolution": OrderResolutionInfo;
  "refunds": Array<RefundInfo>;
  "jobs": Array<BillingJobInfo>;
  "jobRuns": Array<BillingJobRunInfo>;
  "paymentEnabled": boolean;
}

export interface RefundInfo {
  "id": string;
  "status": string;
  "amount": number;
  "reason": string;
  "decisionNote": string;
  "actorName": string;
  "createdAt": string;
  "decidedAt": string;
  "completedAt": string;
  "lastError": string;
}

export interface BillingJobInfo {
  "id": string;
  "refundId": string;
  "kind": string;
  "status": string;
  "attempts": number;
  "failures": number;
  "nextRunAt": string;
  "lastOutcome": string;
  "lastError": string;
  "updatedAt": string;
}

export interface BillingJobRunInfo {
  "id": string;
  "jobId": string;
  "attempt": number;
  "outcome": string;
  "errorCode": string;
  "startedAt": string;
  "finishedAt": string;
}

export interface RequestRefundReq {
  "orderId": string;
  "clientRequestId": string;
  "reason": string;
}

export interface DecideRefundReq {
  "orderId": string;
  "refundId": string;
  "clientRequestId": string;
  "decision": string;
  "note": string;
}

export interface RetryBillingJobReq {
  "orderId": string;
  "jobId": string;
}

export interface AdminOrdersResp {
  "items": Array<AdminOrderInfo>;
  "total": number;
}

export interface ResolveOrderReq {
  "orderId": string;
  "clientRequestId": string;
  "action": string;
  "note": string;
  "refundReference"?: string;
}

export interface TeamInfo {
  "organizationId": string;
  "id": string;
  "name": string;
  "role": string;
  "ownerId": string;
  "memberCount": number;
}

export interface TeamsResp {
  "items": Array<TeamInfo>;
}

export interface CreateTeamReq {
  "name": string;
  "clientRequestId": string;
}

export interface TeamIdReq {
  "teamId": string;
}

export interface RenameTeamReq {
  "teamId": string;
  "name": string;
}

export interface TeamMembersReq {
  "teamId": string;
}

export interface UpdateTeamMemberReq {
  "account"?: string;
  "teamId": string;
  "email"?: string;
  "role": string;
}

export interface RemoveTeamMemberReq {
  "teamId": string;
  "userId": string;
}

export interface MoveFileTeamReq {
  "fileId": string;
  "teamId": string;
}

export interface PlanInfo {
  "id": string;
  "name": string;
  "amount": number;
  "teamLimit": number;
}

export interface BillingResp {
  "plans": Array<PlanInfo>;
  "plan": string;
  "expiresAt": string;
  "active": boolean;
  "teamLimit": number;
  "ownedTeams": number;
  "paymentEnabled": boolean;
  "canActivateTestPlan": boolean;
  "testSubscription": boolean;
  "orders": Array<OrderInfo>;
}

export interface CreateOrderReq {
  "plan": string;
  "clientRequestId": string;
}

export interface OrderIdReq {
  "orderId": string;
}

export interface OrderInfo {
  "id": string;
  "plan": string;
  "amount": number;
  "status": string;
  "createdAt": string;
  "expiresAt": string;
  "paidAt": string;
  "resolution": OrderResolutionInfo;
  "refund": RefundInfo;
}

export interface CheckoutResp {
  "url": string;
}

export interface MailStatusResp {
  "mode": string;
}

export interface RequestEmailRecoveryReq {
  "email": string;
}

export interface VerifyEmailReq {
  "code": string;
}

export interface EmailSettingsResp {
  "email": string;
  "verified": boolean;
  "notifications": boolean;
  "mode": string;
}

export interface EmailSettingsReq {
  "notifications": boolean;
}

export interface CommentInfo {
  "id": string;
  "authorId": string;
  "author": string;
  "content": string;
  "mentions": Array<string>;
  "createdAt": string;
}

export interface CommentThreadInfo {
  "areaWidth"?: number;
  "areaHeight"?: number;
  "proofread"?: boolean;
  "id": string;
  "authorId": string;
  "pageId": string;
  "nodeId": string;
  "x": number;
  "y": number;
  "resolved": boolean;
  "messages": Array<CommentInfo>;
}

export interface CommentsReq {
  "proofread"?: boolean;
  "fileId": string;
  "resolved"?: boolean;
  "page": number;
}

export interface CommentsResp {
  "items": Array<CommentThreadInfo>;
  "total": number;
}

export interface CommentPinInfo {
  "areaWidth"?: number;
  "areaHeight"?: number;
  "proofread"?: boolean;
  "id": string;
  "pageId": string;
  "nodeId": string;
  "x": number;
  "y": number;
  "count": number;
}

export interface CommentPinsResp {
  "items": Array<CommentPinInfo>;
}

export interface CommentThreadReq {
  "fileId": string;
  "threadId": string;
}

export interface AddCommentReq {
  "areaWidth"?: number;
  "areaHeight"?: number;
  "proofread"?: boolean;
  "fileId": string;
  "id": string;
  "threadId": string;
  "content": string;
  "mentions": Array<string>;
  "pageId": string;
  "nodeId": string;
  "x": number;
  "y": number;
}

export interface ResolveCommentReq {
  "fileId": string;
  "threadId": string;
  "resolved": boolean;
}

export interface DeleteCommentReq {
  "fileId": string;
  "commentId": string;
}

export interface NotificationsReq {
  "page": number;
}

export interface NotificationInfo {
  "nodeId"?: string;
  "pageId"?: string;
  "fromVersion"?: number;
  "toVersion"?: number;
  "id": string;
  "fileId": string;
  "threadId": string;
  "fileName": string;
  "author": string;
  "content": string;
  "kind": string;
  "read": boolean;
  "createdAt": string;
}

export interface NotificationsResp {
  "items": Array<NotificationInfo>;
  "total": number;
  "unread": number;
}

export interface ReadNotificationsReq {
  "ids": Array<string>;
}

export interface FolderInfo {
  "id": string;
  "parentId": string;
  "name": string;
}

export interface ListFoldersResp {
  "items": Array<FolderInfo>;
}

export interface CreateFolderReq {
  "name": string;
  "parentId"?: string;
}

export interface RenameFolderReq {
  "folderId": string;
  "name": string;
}

export interface FolderIdReq {
  "folderId": string;
}

export interface MoveFolderReq {
  "folderId": string;
  "parentId": string;
}

export interface MoveFileReq {
  "fileId": string;
  "folderId": string;
}

export interface ThumbnailReq {
  "fileId": string;
  "version": number;
  "data": string;
}

export interface VersionInfo {
  "version": number;
  "name": string;
  "label": string;
  "actor": string;
  "createdAt": string;
}

export interface VersionsResp {
  "items": Array<VersionInfo>;
}

export interface VersionReq {
  "fileId": string;
  "version": number;
}

export interface NameVersionReq {
  "fileId": string;
  "version": number;
  "label": string;
}

export interface RestoreVersionReq {
  "fileId": string;
  "version": number;
  "baseVersion": number;
  "mutationId": string;
}

export interface MemberInfo {
  "userId": string;
  "email": string;
  "displayName": string;
  "role": string;
}

export interface MembersResp {
  "teamId"?: string;
  "items": Array<MemberInfo>;
}

export interface HandoffState {
  "nodeId": string;
  "changed": boolean;
  "baselineVersion": number;
  "seenVersion": number;
  "baselineAvailable": boolean;
}

export interface HandoffResp {
  "items": Array<HandoffState>;
  "version": number;
}

export interface AddMemberReq {
  "account"?: string;
  "fileId": string;
  "email"?: string;
  "role": string;
}

export interface RemoveMemberReq {
  "fileId": string;
  "userId": string;
}

export interface SceneChange {
  "path": Array<string>;
  "hadBefore": boolean;
  "before": unknown;
  "hasAfter": boolean;
  "after": unknown;
}

export interface ApplyOperationsReq {
  "delta"?: boolean;
  "fileId": string;
  "mutationId": string;
  "baseVersion": number;
  "changes": Array<SceneChange>;
}

export interface ApplyOperationsResp {
  "delta": boolean;
  "baseVersion": number;
  "changes": Array<SceneChange>;
  "version": number;
  "committedVersion": number;
  "scene": Record<string, unknown>;
}

export interface Presence {
  "viewX"?: number;
  "viewY"?: number;
  "zoom"?: number;
  "clientId": string;
  "userId": string;
  "displayName": string;
  "pageId": string;
  "x": number;
  "y": number;
  "active": boolean;
  "selection": Array<string>;
}

export interface SyncFileReq {
  "viewX"?: number;
  "viewY"?: number;
  "zoom"?: number;
  "delta"?: boolean;
  "fileId": string;
  "clientId": string;
  "version": number;
  "pageId": string;
  "x": number;
  "y": number;
  "active": boolean;
  "selection": Array<string>;
}

export interface SyncFileResp {
  "delta": boolean;
  "baseVersion": number;
  "changes": Array<SceneChange>;
  "version": number;
  "name": string;
  "role": string;
  "changed": boolean;
  "scene": Record<string, unknown>;
  "peers": Array<Presence>;
}

export interface HealthResp {
  "status": string;
  "service": string;
  "version": string;
}

export interface ReadyResp {
  "status": string;
  "dependencies": Record<string, string>;
}

export interface RegisterReq {
  "email": string;
  "password": string;
  "displayName": string;
}

export interface LoginReq {
  "email": string;
  "password": string;
}

export interface UserInfo {
  "id": string;
  "email": string;
  "displayName": string;
}

export interface LoginResp {
  "refreshToken": string;
  "accessToken": string;
  "expiresAt": string;
  "user": UserInfo;
}

export interface RefreshReq {
  "refreshToken": string;
}

export interface ChangePasswordReq {
  "currentPassword": string;
  "newPassword": string;
}

export interface RecoveryCodeReq {
  "password": string;
}

export interface RecoveryCodeResp {
  "code": string;
}

export interface ResetPasswordReq {
  "email": string;
  "code": string;
  "newPassword": string;
}

export interface ListFilesReq {
  "teamId"?: string;
  "search"?: string;
  "folderId"?: string;
  "trash"?: boolean;
  "page": number;
  "pageSize": number;
}

export interface FileInfo {
  "teamId"?: string;
  "folderId"?: string;
  "thumbnail"?: string;
  "thumbnailVersion"?: number;
  "deletedAt"?: string;
  "role": string;
  "id": string;
  "name": string;
  "version": number;
  "updatedAt": string;
}

export interface ListFilesResp {
  "items": Array<FileInfo>;
  "total": number;
}

export interface CreateFileReq {
  "teamId"?: string;
  "name": string;
  "clientRequestId": string;
}

export interface FileIdReq {
  "fileId": string;
}

export interface RenameFileReq {
  "fileId": string;
  "name": string;
}

export interface DocumentResp {
  "disableCopy"?: boolean;
  "disableDownload"?: boolean;
  "role": string;
  "fileId": string;
  "name": string;
  "version": number;
  "scene": Record<string, unknown>;
  "savedAt": string;
}

export interface SaveDocumentReq {
  "fileId": string;
  "baseVersion": number;
  "mutationId": string;
  "scene": Record<string, unknown>;
}

export interface SaveDocumentResp {
  "fileId": string;
  "version": number;
  "mutationId": string;
  "savedAt": string;
}

export interface CreateShareReq {
  "disableCopy"?: boolean;
  "disableDownload"?: boolean;
  "releaseVersion"?: number;
  "rootId"?: string;
  "note"?: string;
  "fileId": string;
  "expiresInHours": number;
}

export interface ShareInfo {
  "disableCopy"?: boolean;
  "disableDownload"?: boolean;
  "releaseVersion"?: number;
  "rootId"?: string;
  "rootName"?: string;
  "note"?: string;
  "id": string;
  "expiresAt": string;
  "revoked": boolean;
  "createdAt": string;
}

export interface CreateShareResp {
  "id": string;
  "url": string;
  "expiresAt": string;
}

export interface ListSharesResp {
  "items": Array<ShareInfo>;
}

export interface RevokeShareReq {
  "fileId": string;
  "shareId": string;
}

export interface ShareReadReq {
  "shareId": string;
  "X-Share-Token": string;
}

export interface ManifestResp {
  "disableCopy"?: boolean;
  "disableDownload"?: boolean;
  "releaseNote"?: string;
  "releaseArea"?: string;
  "releaseExpiresAt"?: string;
  "fixed"?: boolean;
  "fileId": string;
  "name": string;
  "version": number;
  "canInspect": boolean;
  "updatedAt": string;
}

export interface InitAssetReq {
  "fileId": string;
  "contentType": string;
  "size": number;
  "sha256": string;
}

export interface InitAssetResp {
  "assetId": string;
  "uploadUrl": string;
  "headers": Record<string, string>;
  "expiresAt": string;
}

export interface AssetIdReq {
  "fileId": string;
  "assetId": string;
}

export interface AssetInfo {
  "assetId": string;
  "contentType": string;
  "size": number;
  "sha256": string;
  "state": string;
  "width": number;
  "height": number;
}

export interface ReadAssetReq {
  "fileId": string;
  "assetId": string;
  "Authorization"?: string;
  "X-Share-Id"?: string;
  "X-Share-Token"?: string;
}

export interface ClientErrorReq {
  "source": string;
  "message": string;
  "stack"?: string;
  "url"?: string;
  "at"?: string;
  "componentStack"?: string;
}

export interface ClientErrorResp {
  "accepted": boolean;
}

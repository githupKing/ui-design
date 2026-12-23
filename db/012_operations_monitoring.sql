BEGIN;
CREATE TABLE IF NOT EXISTS operations_snapshots (
 id integer PRIMARY KEY CHECK(id=1), collected_at timestamptz NOT NULL,
 report jsonb NOT NULL CHECK(jsonb_typeof(report)='object')
);
CREATE TABLE IF NOT EXISTS operations_alerts (
 id uuid PRIMARY KEY, code varchar(64) NOT NULL,
 severity varchar(16) NOT NULL CHECK(severity IN ('warning','critical')),
 title varchar(120) NOT NULL, detail varchar(1000) NOT NULL,
 opened_at timestamptz NOT NULL, last_seen_at timestamptz NOT NULL,
 resolved_at timestamptz, acknowledged_at timestamptz,
 acknowledged_user_id uuid REFERENCES app_users(id) ON DELETE SET NULL,
 acknowledged_by varchar(80) NOT NULL DEFAULT '', note varchar(500) NOT NULL DEFAULT ''
);
CREATE UNIQUE INDEX IF NOT EXISTS operations_alerts_active_code ON operations_alerts(code) WHERE resolved_at IS NULL;
CREATE INDEX IF NOT EXISTS operations_alerts_history ON operations_alerts(opened_at DESC,id);
CREATE TABLE IF NOT EXISTS operations_backup_policies (
 id integer PRIMARY KEY CHECK(id=1), version bigint NOT NULL DEFAULT 1,
 keep_days integer NOT NULL DEFAULT 30 CHECK(keep_days BETWEEN 7 AND 3650),
 minimum_verified integer NOT NULL DEFAULT 14 CHECK(minimum_verified BETWEEN 3 AND 365),
 updated_at timestamptz NOT NULL DEFAULT now(), actor_name varchar(80) NOT NULL DEFAULT '系统默认'
);
INSERT INTO operations_backup_policies(id) VALUES(1) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS operations_backup_jobs (
 id uuid PRIMARY KEY, actor_id uuid REFERENCES app_users(id) ON DELETE SET NULL,
 actor_name varchar(80) NOT NULL, client_request_id uuid NOT NULL,
 kind varchar(16) NOT NULL CHECK(kind IN ('backup','verify','prune')),
 target varchar(32) NOT NULL DEFAULT '', plan_token varchar(64) NOT NULL DEFAULT '',
 note varchar(500) NOT NULL, status varchar(16) NOT NULL DEFAULT 'queued'
 CHECK(status IN ('queued','running','succeeded','failed')),
 created_at timestamptz NOT NULL DEFAULT now(), started_at timestamptz, finished_at timestamptz,
 error_code varchar(64) NOT NULL DEFAULT '', result varchar(1000) NOT NULL DEFAULT '',
 UNIQUE(actor_id,client_request_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS operations_backup_jobs_single_active ON operations_backup_jobs((1)) WHERE status IN ('queued','running');
CREATE INDEX IF NOT EXISTS operations_backup_jobs_history ON operations_backup_jobs(created_at DESC,id);
ALTER TABLE sms_challenges ADD COLUMN IF NOT EXISTS delivery_status varchar(16) NOT NULL DEFAULT 'unknown'
 CHECK(delivery_status IN ('unknown','sent','failed'));
CREATE INDEX IF NOT EXISTS sms_delivery_failed_created ON sms_challenges(created_at) WHERE delivery_status='failed';
COMMIT;

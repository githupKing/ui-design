BEGIN;
CREATE TABLE IF NOT EXISTS file_handoffs (
 file_id uuid NOT NULL REFERENCES design_files(id) ON DELETE CASCADE,
 node_id varchar(128) NOT NULL,
 page_id varchar(128) NOT NULL,
 node_name text NOT NULL,
 status varchar(16) NOT NULL DEFAULT '',
 assignee_id uuid,
 due_date varchar(10) NOT NULL DEFAULT '',
 revision varchar(36) NOT NULL DEFAULT '',
 baseline_hash varchar(64) NOT NULL DEFAULT '',
 baseline_version bigint NOT NULL DEFAULT 0,
 seen_version bigint NOT NULL,
 changed boolean NOT NULL DEFAULT false,
 PRIMARY KEY(file_id,node_id)
);
CREATE TABLE IF NOT EXISTS design_notifications (
 id uuid PRIMARY KEY,
 user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
 file_id uuid NOT NULL REFERENCES design_files(id) ON DELETE CASCADE,
 actor_id uuid REFERENCES app_users(id) ON DELETE SET NULL,
 node_id varchar(128) NOT NULL,
 page_id varchar(128) NOT NULL,
 kind varchar(24) NOT NULL CHECK(kind IN ('design_changed','handoff_ready','handoff_assigned')),
 content text NOT NULL,
 event_version bigint NOT NULL,
 from_version bigint NOT NULL,
 to_version bigint NOT NULL,
 read_at timestamptz,
 created_at timestamptz NOT NULL,
 UNIQUE(user_id,file_id,node_id,kind,event_version)
);
CREATE INDEX IF NOT EXISTS design_notifications_user_idx ON design_notifications(user_id,created_at DESC);
COMMIT;

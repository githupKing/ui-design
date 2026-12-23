BEGIN;
CREATE TABLE IF NOT EXISTS plugin_audit_events (
 id uuid PRIMARY KEY,
 plugin_id uuid NOT NULL REFERENCES design_plugins(id) ON DELETE CASCADE,
 actor_id uuid NOT NULL REFERENCES app_users(id),
 action text NOT NULL CHECK(action IN ('publish','withdraw','install')),
 version bigint NOT NULL DEFAULT 0,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS plugin_audit_events_plugin ON plugin_audit_events(plugin_id, created_at DESC);
COMMIT;

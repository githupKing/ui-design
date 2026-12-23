BEGIN;
ALTER TABLE app_users ADD COLUMN IF NOT EXISTS recovery_hash bytea;
CREATE TABLE IF NOT EXISTS auth_sessions (
 id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
 token_hash bytea NOT NULL, previous_hash bytea, previous_until timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL,
 revoked_at timestamptz, last_used_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS auth_sessions_user_idx ON auth_sessions(user_id,created_at DESC);
COMMIT;

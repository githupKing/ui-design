BEGIN;
ALTER TABLE app_users ADD COLUMN IF NOT EXISTS email_verified_at timestamptz;
ALTER TABLE app_users ADD COLUMN IF NOT EXISTS notification_mail boolean NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS mail_tokens (
 id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
 purpose text NOT NULL CHECK(purpose IN ('verify','recover')), token_hash bytea NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL, used_at timestamptz
);
CREATE INDEX IF NOT EXISTS mail_tokens_user_idx ON mail_tokens(user_id,purpose,created_at DESC);
CREATE TABLE IF NOT EXISTS mail_jobs (
 id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
 kind text NOT NULL CHECK(kind IN ('verify','recover','comment')),
 token_id uuid REFERENCES mail_tokens(id) ON DELETE CASCADE,
 comment_id uuid REFERENCES file_comments(id) ON DELETE CASCADE,
 created_at timestamptz NOT NULL DEFAULT now(), available_at timestamptz NOT NULL DEFAULT now(),
 attempts int NOT NULL DEFAULT 0, sent_at timestamptz, last_error text NOT NULL DEFAULT '',
 CHECK((kind='comment' AND comment_id IS NOT NULL AND token_id IS NULL) OR (kind IN ('verify','recover') AND token_id IS NOT NULL AND comment_id IS NULL))
);
CREATE INDEX IF NOT EXISTS mail_jobs_pending_idx ON mail_jobs(available_at) WHERE sent_at IS NULL AND attempts < 5;
CREATE INDEX IF NOT EXISTS mail_jobs_user_idx ON mail_jobs(user_id,created_at);
COMMIT;

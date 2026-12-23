BEGIN;
CREATE TABLE IF NOT EXISTS comment_threads (
 id uuid PRIMARY KEY, file_id uuid NOT NULL REFERENCES design_files(id) ON DELETE CASCADE,
 author_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
 page_id text NOT NULL, node_id text NOT NULL DEFAULT '', x double precision NOT NULL, y double precision NOT NULL,
 resolved boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(id,file_id)
);
CREATE INDEX IF NOT EXISTS comment_threads_file_idx ON comment_threads(file_id,updated_at DESC,id);
CREATE TABLE IF NOT EXISTS file_comments (
 id uuid PRIMARY KEY, file_id uuid NOT NULL, thread_id uuid NOT NULL,
 author_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
 content text NOT NULL CHECK(char_length(content) BETWEEN 1 AND 2000), mentions jsonb NOT NULL DEFAULT '[]',
 request_hash bytea NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(thread_id,file_id) REFERENCES comment_threads(id,file_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS file_comments_thread_idx ON file_comments(thread_id,created_at,id);
CREATE INDEX IF NOT EXISTS file_comments_author_idx ON file_comments(author_id,created_at);
CREATE TABLE IF NOT EXISTS comment_notifications (
 id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
 comment_id uuid NOT NULL REFERENCES file_comments(id) ON DELETE CASCADE,
 kind text NOT NULL CHECK(kind IN ('mention','reply')), read_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(user_id,comment_id)
);
CREATE INDEX IF NOT EXISTS notifications_user_idx ON comment_notifications(user_id,created_at DESC,id);
COMMIT;

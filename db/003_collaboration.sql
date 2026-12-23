BEGIN;
CREATE TABLE IF NOT EXISTS file_members (
 file_id uuid NOT NULL REFERENCES design_files(id) ON DELETE CASCADE,
 user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
 role text NOT NULL CHECK (role IN ('editor','viewer')),
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY (file_id,user_id)
);
CREATE INDEX IF NOT EXISTS file_members_user_idx ON file_members(user_id,file_id);
CREATE TABLE IF NOT EXISTS file_operations (
 file_id uuid NOT NULL REFERENCES design_files(id) ON DELETE CASCADE,
 actor_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
 mutation_id uuid NOT NULL,
 request_hash bytea NOT NULL,
 result_version bigint NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(file_id,actor_id,mutation_id)
);
CREATE INDEX IF NOT EXISTS file_operations_created_idx ON file_operations(created_at);
COMMIT;

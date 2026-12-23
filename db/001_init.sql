BEGIN;

CREATE TABLE app_users (
 id uuid PRIMARY KEY,
 email varchar(254) NOT NULL,
 password_hash text NOT NULL,
 display_name varchar(80) NOT NULL,
 disabled_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK (email = lower(trim(email)))
);
CREATE UNIQUE INDEX app_users_email_unique ON app_users(email);

CREATE TABLE design_files (
 id uuid PRIMARY KEY,
 owner_id uuid NOT NULL REFERENCES app_users(id),
 client_request_id uuid NOT NULL,
 name varchar(120) NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120),
 current_version bigint NOT NULL DEFAULT 1 CHECK (current_version BETWEEN 1 AND 9007199254740991),
 scene jsonb NOT NULL CHECK (jsonb_typeof(scene) = 'object'),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 deleted_at timestamptz,
 UNIQUE (owner_id, client_request_id)
);
CREATE INDEX design_files_owner_updated ON design_files(owner_id, updated_at DESC, id) WHERE deleted_at IS NULL;

CREATE TABLE file_save_requests (
 file_id uuid NOT NULL REFERENCES design_files(id),
 mutation_id uuid NOT NULL,
 request_hash bytea NOT NULL CHECK (octet_length(request_hash) = 32),
 base_version bigint NOT NULL CHECK (base_version >= 1),
 result_version bigint NOT NULL CHECK (result_version = base_version + 1),
 saved_at timestamptz NOT NULL,
 PRIMARY KEY (file_id, mutation_id)
);
CREATE INDEX file_save_requests_saved_at ON file_save_requests(saved_at);

CREATE TABLE file_assets (
 id uuid PRIMARY KEY,
 file_id uuid NOT NULL REFERENCES design_files(id),
 upload_object_key text NOT NULL UNIQUE,
 object_key text NOT NULL UNIQUE,
 content_type varchar(80) NOT NULL CHECK (content_type IN ('image/png','image/jpeg','image/webp')),
 expected_size bigint NOT NULL CHECK (expected_size BETWEEN 1 AND 5242880),
 expected_sha256 bytea NOT NULL CHECK (octet_length(expected_sha256) = 32),
 actual_size bigint,
 actual_sha256 bytea,
 width integer,
 height integer,
 state varchar(16) NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','ready','failed')),
 created_at timestamptz NOT NULL DEFAULT now(),
 ready_at timestamptz,
 CHECK (upload_object_key <> object_key),
 CHECK (state <> 'ready' OR (
  actual_size IS NOT NULL AND actual_size = expected_size AND
  actual_sha256 IS NOT NULL AND actual_sha256 = expected_sha256 AND
  width IS NOT NULL AND height IS NOT NULL AND width > 0 AND height > 0 AND
  width::bigint * height::bigint <= 20000000 AND ready_at IS NOT NULL
 ))
);
CREATE INDEX file_assets_file_state ON file_assets(file_id, state);

CREATE TABLE file_shares (
 id uuid PRIMARY KEY,
 file_id uuid NOT NULL REFERENCES design_files(id),
 created_by uuid NOT NULL REFERENCES app_users(id),
 token_hash bytea NOT NULL CHECK (octet_length(token_hash) = 32),
 created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL,
 revoked_at timestamptz,
 CHECK (expires_at > created_at)
);
CREATE INDEX file_shares_file_created ON file_shares(file_id, created_at DESC);

CREATE TABLE audit_events (
 id uuid PRIMARY KEY,
 actor_user_id uuid REFERENCES app_users(id),
 file_id uuid REFERENCES design_files(id),
 action varchar(40) NOT NULL,
 request_id varchar(80) NOT NULL,
 metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_events_file_created ON audit_events(file_id, created_at DESC);

COMMIT;

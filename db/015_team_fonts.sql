BEGIN;
CREATE TABLE IF NOT EXISTS team_fonts (
 id uuid PRIMARY KEY,
 team_id uuid NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
 family text NOT NULL CHECK (length(family) BETWEEN 1 AND 120),
 style text NOT NULL CHECK (style IN ('normal','italic')),
 weight integer NOT NULL CHECK (weight BETWEEN 100 AND 900),
 source_name text NOT NULL,
 sha256 bytea NOT NULL CHECK (octet_length(sha256)=32),
 data bytea NOT NULL CHECK (octet_length(data) BETWEEN 1 AND 20971520),
 created_by uuid NOT NULL REFERENCES app_users(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 archived_at timestamptz,
 UNIQUE(team_id,sha256)
);
CREATE INDEX IF NOT EXISTS team_fonts_catalog_idx ON team_fonts(team_id,created_at DESC);
COMMIT;

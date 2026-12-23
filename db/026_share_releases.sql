BEGIN;
-- Payload lives independently of the rolling file_versions window.
-- Keep small metadata for the owner's link history after removing an expired payload.
CREATE TABLE IF NOT EXISTS file_share_releases (
 share_id uuid PRIMARY KEY REFERENCES file_shares(id) ON DELETE CASCADE,
 file_id uuid NOT NULL REFERENCES design_files(id),
 version bigint NOT NULL CHECK (version > 0),
 name text NOT NULL,
 root_id text NOT NULL DEFAULT '',
 root_name text NOT NULL DEFAULT '',
 note text NOT NULL DEFAULT '',
 saved_at timestamptz NOT NULL,
 scene jsonb
);
CREATE INDEX IF NOT EXISTS file_share_releases_assets ON file_share_releases (file_id) WHERE scene IS NOT NULL;
COMMIT;

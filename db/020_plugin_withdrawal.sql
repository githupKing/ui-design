BEGIN;
ALTER TABLE plugin_versions ADD COLUMN IF NOT EXISTS withdrawn boolean NOT NULL DEFAULT false;
COMMIT;

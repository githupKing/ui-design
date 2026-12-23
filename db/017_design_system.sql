BEGIN;
ALTER TABLE library_releases ADD COLUMN IF NOT EXISTS style_count integer NOT NULL DEFAULT 0 CHECK(style_count >= 0);
ALTER TABLE library_releases ADD COLUMN IF NOT EXISTS variable_count integer NOT NULL DEFAULT 0 CHECK(variable_count >= 0);
UPDATE library_releases r SET style_count=(SELECT count(*) FROM jsonb_each(COALESCE(r.scene->'styles','{}'::jsonb)) s WHERE s.value->>'kind' <> 'grid' AND s.value->>'published'='true' AND s.value->'library' IS NULL),variable_count=(SELECT count(*) FROM jsonb_each(COALESCE(r.scene->'variables'->'items','{}'::jsonb)) v WHERE v.value->>'published'='true' AND v.value->'library' IS NULL);
COMMIT;

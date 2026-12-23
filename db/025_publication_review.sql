BEGIN;
ALTER TABLE community_resources ADD COLUMN IF NOT EXISTS review_status text NOT NULL DEFAULT 'draft'
  CHECK (review_status IN ('draft','pending','approved','rejected'));
ALTER TABLE community_resources ADD COLUMN IF NOT EXISTS review_note text NOT NULL DEFAULT '';
ALTER TABLE community_resources ADD COLUMN IF NOT EXISTS submission_id uuid;
ALTER TABLE community_resources ADD COLUMN IF NOT EXISTS reviewed_at timestamptz;
ALTER TABLE community_resources ADD COLUMN IF NOT EXISTS reviewed_by uuid;
UPDATE community_resources SET review_status='approved',submission_id=gen_random_uuid()
 WHERE published AND submission_id IS NULL;
CREATE INDEX IF NOT EXISTS community_review ON community_resources(review_status,updated_at DESC);
CREATE TABLE IF NOT EXISTS community_reviews(
 submission_id uuid PRIMARY KEY, resource_id uuid NOT NULL REFERENCES community_resources(id) ON DELETE CASCADE,
 reviewer_id uuid NOT NULL, version bigint NOT NULL, decision text NOT NULL CHECK(decision IN ('approve','reject')),
 note text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
-- Only the current release has trustworthy pre-migration access metadata.
ALTER TABLE plugin_versions ADD COLUMN IF NOT EXISTS audience text NOT NULL DEFAULT '';
UPDATE plugin_versions v SET audience=CASE WHEN p.scope='public' AND p.review_status='approved' THEN 'public'
 WHEN p.scope='organization' THEN p.organization_id::text ELSE '' END
 FROM design_plugins p WHERE p.id=v.plugin_id AND p.current_version=v.version AND v.audience='';
COMMIT;

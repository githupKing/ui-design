BEGIN;
CREATE TABLE IF NOT EXISTS client_error_reports (
 id uuid PRIMARY KEY,
 source text NOT NULL,
 at text NOT NULL DEFAULT '',
 url text NOT NULL DEFAULT '',
 message text NOT NULL,
 stack text NOT NULL DEFAULT '',
 component_stack text NOT NULL DEFAULT '',
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS client_error_reports_created ON client_error_reports(created_at DESC);
COMMIT;

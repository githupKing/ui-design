BEGIN;
CREATE TABLE IF NOT EXISTS library_releases (
 file_id uuid NOT NULL REFERENCES design_files(id) ON DELETE CASCADE,
 version bigint NOT NULL CHECK(version > 0),
 name text NOT NULL,
 notes text NOT NULL DEFAULT '' CHECK(length(notes) <= 2000),
 scene jsonb NOT NULL,
 component_count integer NOT NULL CHECK(component_count >= 0),
 grid_count integer NOT NULL CHECK(grid_count >= 0),
 published_by uuid REFERENCES app_users(id) ON DELETE SET NULL,
 published_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(file_id,version)
);
COMMIT;

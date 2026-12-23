BEGIN;
CREATE TABLE IF NOT EXISTS design_folders (
 id uuid PRIMARY KEY,
 owner_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
 parent_id uuid,
 name varchar(120) NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 120),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(id,owner_id),
 FOREIGN KEY(parent_id,owner_id) REFERENCES design_folders(id,owner_id)
);
CREATE INDEX IF NOT EXISTS design_folders_owner_parent ON design_folders(owner_id,parent_id);
ALTER TABLE design_files ADD COLUMN IF NOT EXISTS folder_id uuid;
ALTER TABLE design_files ADD COLUMN IF NOT EXISTS thumbnail text NOT NULL DEFAULT '' CHECK(length(thumbnail)<=90000);
ALTER TABLE design_files ADD COLUMN IF NOT EXISTS thumbnail_version bigint NOT NULL DEFAULT 0;
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='design_files_folder_owner_fk') THEN
  ALTER TABLE design_files ADD CONSTRAINT design_files_folder_owner_fk FOREIGN KEY(folder_id,owner_id) REFERENCES design_folders(id,owner_id);
 END IF;
END $$;
CREATE TABLE IF NOT EXISTS file_versions (
 file_id uuid NOT NULL REFERENCES design_files(id) ON DELETE CASCADE,
 version bigint NOT NULL CHECK(version>=1),
 name varchar(120) NOT NULL,
 label varchar(120) NOT NULL DEFAULT '',
 scene jsonb NOT NULL CHECK(jsonb_typeof(scene)='object'),
 actor_id uuid REFERENCES app_users(id) ON DELETE SET NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(file_id,version)
);
CREATE INDEX IF NOT EXISTS file_versions_recent ON file_versions(file_id,version DESC);
COMMIT;

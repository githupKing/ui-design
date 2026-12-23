BEGIN;
ALTER TABLE design_files ADD COLUMN IF NOT EXISTS create_request_name varchar(120);
UPDATE design_files SET create_request_name = name WHERE create_request_name IS NULL;
ALTER TABLE design_files ALTER COLUMN create_request_name SET NOT NULL;
COMMIT;

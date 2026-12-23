BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE file_shares
  ADD COLUMN IF NOT EXISTS disable_copy boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS disable_download boolean NOT NULL DEFAULT false;
ALTER TABLE comment_threads
  ADD COLUMN IF NOT EXISTS area_width double precision NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS area_height double precision NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS proofread boolean NOT NULL DEFAULT false;
COMMIT;

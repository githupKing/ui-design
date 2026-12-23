BEGIN;
ALTER TABLE app_users ADD COLUMN IF NOT EXISTS phone varchar(16);
ALTER TABLE app_users ALTER COLUMN email DROP NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS app_users_phone_unique ON app_users(phone) WHERE phone IS NOT NULL;
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='app_users_phone_valid' AND conrelid='app_users'::regclass) THEN
  ALTER TABLE app_users ADD CONSTRAINT app_users_phone_valid CHECK (phone IS NULL OR phone ~ '^1[3-9][0-9]{9}$');
 END IF;
END $$;
CREATE TABLE IF NOT EXISTS sms_challenges (
 id uuid PRIMARY KEY,
 phone varchar(16) NOT NULL,
 purpose varchar(16) NOT NULL CHECK (purpose IN ('signin','bind')),
 user_id uuid REFERENCES app_users(id) ON DELETE CASCADE,
 ip_hash varchar(64) NOT NULL,
 code_hash bytea NOT NULL,
 attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
 created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL,
 consumed_at timestamptz
);
CREATE INDEX IF NOT EXISTS sms_challenges_phone_created ON sms_challenges(phone,created_at DESC);
CREATE INDEX IF NOT EXISTS sms_challenges_ip_created ON sms_challenges(ip_hash,created_at DESC);
COMMIT;

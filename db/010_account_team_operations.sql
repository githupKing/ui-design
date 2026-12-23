BEGIN;
ALTER TABLE sms_challenges DROP CONSTRAINT IF EXISTS sms_challenges_purpose_check;
ALTER TABLE sms_challenges ADD CONSTRAINT sms_challenges_purpose_check CHECK (purpose IN ('signin','bind','change_old','change_new'));

-- Creation receipts follow the creator, not a mutable team/file owner.
ALTER TABLE teams ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES app_users(id);
UPDATE teams SET created_by=owner_id WHERE created_by IS NULL;
ALTER TABLE teams ALTER COLUMN created_by SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS teams_creator_request_unique ON teams(created_by,client_request_id);
ALTER TABLE teams DROP CONSTRAINT IF EXISTS teams_owner_id_client_request_id_key;
UPDATE design_files SET created_by=owner_id WHERE created_by IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS design_files_creator_request_unique ON design_files(created_by,client_request_id);
ALTER TABLE design_files DROP CONSTRAINT IF EXISTS design_files_owner_id_client_request_id_key;

CREATE TABLE IF NOT EXISTS team_transfers (
 id uuid PRIMARY KEY,
 team_id uuid NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
 from_user_id uuid NOT NULL REFERENCES app_users(id),
 to_user_id uuid NOT NULL REFERENCES app_users(id),
 client_request_id uuid NOT NULL,
 status varchar(16) NOT NULL CHECK (status IN ('pending','accepted','rejected','cancelled','expired')),
 created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL,
 decided_at timestamptz,
 CHECK (from_user_id <> to_user_id),
 UNIQUE(from_user_id,client_request_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS team_transfers_one_pending ON team_transfers(team_id) WHERE status='pending';
CREATE INDEX IF NOT EXISTS team_transfers_recipient ON team_transfers(to_user_id,created_at DESC);

DO $$ BEGIN
 IF to_regclass('payment_refunds') IS NULL THEN
  ALTER TABLE payment_orders DROP CONSTRAINT IF EXISTS payment_orders_status_check;
  ALTER TABLE payment_orders ADD CONSTRAINT payment_orders_status_check CHECK (status IN ('pending','paid','closed','review','resolved'));
 END IF;
END $$;
CREATE TABLE IF NOT EXISTS order_resolutions (
 order_id uuid PRIMARY KEY REFERENCES payment_orders(id),
 actor_id uuid NOT NULL REFERENCES app_users(id),
 actor_name varchar(80) NOT NULL,
 client_request_id uuid NOT NULL,
 action varchar(24) NOT NULL CHECK (action IN ('grant','record_refund')),
 note varchar(1000) NOT NULL,
 refund_reference varchar(128) NOT NULL DEFAULT '',
 previous_plan varchar(16) NOT NULL DEFAULT '',
 previous_expires_at timestamptz,
 granted_plan varchar(16) NOT NULL DEFAULT '',
 granted_expires_at timestamptz,
 resolved_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(actor_id,client_request_id),
 CHECK ((action='grant' AND refund_reference='' AND granted_plan IN ('personal','company') AND granted_expires_at IS NOT NULL) OR (action='record_refund' AND length(refund_reference)>0 AND granted_plan='' AND granted_expires_at IS NULL))
);
COMMIT;

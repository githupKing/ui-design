BEGIN;
CREATE TABLE IF NOT EXISTS account_subscriptions (
 user_id uuid PRIMARY KEY REFERENCES app_users(id) ON DELETE CASCADE,
 plan varchar(16) NOT NULL CHECK (plan IN ('personal','company')),
 expires_at timestamptz NOT NULL,
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS teams (
 id uuid PRIMARY KEY,
 owner_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
 name varchar(120) NOT NULL CHECK (char_length(name) > 0),
 client_request_id uuid NOT NULL,
 create_request_name varchar(120) NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(owner_id,client_request_id)
);
CREATE TABLE IF NOT EXISTS team_members (
 team_id uuid NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
 user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
 role varchar(16) NOT NULL CHECK (role IN ('editor','viewer')),
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(team_id,user_id)
);
CREATE INDEX IF NOT EXISTS team_members_user_idx ON team_members(user_id,team_id);
ALTER TABLE design_files ADD COLUMN IF NOT EXISTS team_id uuid REFERENCES teams(id);
ALTER TABLE design_files ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES app_users(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS design_files_team_idx ON design_files(team_id,updated_at);
CREATE TABLE IF NOT EXISTS payment_orders (
 id uuid PRIMARY KEY,
 user_id uuid NOT NULL REFERENCES app_users(id),
 client_request_id uuid NOT NULL,
 plan varchar(16) NOT NULL CHECK (plan IN ('personal','company')),
 amount bigint NOT NULL CHECK ((plan='personal' AND amount=9900) OR (plan='company' AND amount=59900)),
 status varchar(16) NOT NULL CHECK (status IN ('pending','paid','closed','review')),
 app_id varchar(64) NOT NULL,
 seller_id varchar(64) NOT NULL,
 trade_no varchar(128),
 created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL,
 paid_at timestamptz,
 last_query_at timestamptz,
 UNIQUE(user_id,client_request_id),
 UNIQUE(trade_no)
);
CREATE INDEX IF NOT EXISTS payment_orders_user_idx ON payment_orders(user_id,created_at DESC);
-- Later status additions belong in later migrations; replay must not narrow them.
COMMIT;

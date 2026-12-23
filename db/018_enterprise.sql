BEGIN;
CREATE TABLE IF NOT EXISTS organizations (
 id uuid PRIMARY KEY, owner_id uuid NOT NULL REFERENCES app_users(id), name text NOT NULL CHECK(length(name) BETWEEN 1 AND 120),
 client_request_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(owner_id,client_request_id)
);
CREATE TABLE IF NOT EXISTS organization_departments (
 id uuid PRIMARY KEY, organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE, parent_id uuid REFERENCES organization_departments(id),
 name text NOT NULL CHECK(length(name) BETWEEN 1 AND 120), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS organization_departments_org ON organization_departments(organization_id);
CREATE TABLE IF NOT EXISTS organization_members (
 organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE, user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
 role text NOT NULL CHECK(role IN ('admin','member')), status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','suspended')),
 department_id uuid REFERENCES organization_departments(id) ON DELETE SET NULL, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(organization_id,user_id)
);
ALTER TABLE teams ADD COLUMN IF NOT EXISTS organization_id uuid REFERENCES organizations(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS teams_organization ON teams(organization_id);
CREATE TABLE IF NOT EXISTS organization_audits (
 id uuid PRIMARY KEY, organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE, actor_id uuid REFERENCES app_users(id) ON DELETE SET NULL,
 action text NOT NULL, subject text NOT NULL DEFAULT '', metadata jsonb NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS organization_audits_time ON organization_audits(organization_id,created_at DESC,id);
CREATE TABLE IF NOT EXISTS sso_providers (
 id uuid PRIMARY KEY, organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE, name text NOT NULL, kind text NOT NULL CHECK(kind IN ('oidc','saml')),
 enabled boolean NOT NULL DEFAULT false, allow_jit boolean NOT NULL DEFAULT false, config_cipher bytea NOT NULL, revision bigint NOT NULL DEFAULT 1,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sso_providers_org ON sso_providers(organization_id);
CREATE TABLE IF NOT EXISTS sso_identities (
 provider_id uuid NOT NULL REFERENCES sso_providers(id) ON DELETE CASCADE, subject text NOT NULL, user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
 created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(provider_id,subject), UNIQUE(provider_id,user_id)
);
ALTER TABLE auth_sessions ADD COLUMN IF NOT EXISTS sso_provider_id uuid REFERENCES sso_providers(id);
CREATE TABLE IF NOT EXISTS sso_flows (
 id uuid PRIMARY KEY, provider_id uuid NOT NULL REFERENCES sso_providers(id) ON DELETE CASCADE, revision bigint NOT NULL,
 state_hash bytea NOT NULL UNIQUE, proof_hash text NOT NULL, nonce text NOT NULL, verifier text NOT NULL, request_id text NOT NULL DEFAULT '',
 expires_at timestamptz NOT NULL, consumed_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS sso_tickets (
 token_hash bytea PRIMARY KEY, provider_id uuid NOT NULL REFERENCES sso_providers(id) ON DELETE CASCADE, user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
 proof_hash text NOT NULL, expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS sso_assertions (
 provider_id uuid NOT NULL REFERENCES sso_providers(id) ON DELETE CASCADE, assertion_id text NOT NULL, expires_at timestamptz NOT NULL, PRIMARY KEY(provider_id,assertion_id)
);
CREATE TABLE IF NOT EXISTS library_audiences (
 file_id uuid PRIMARY KEY REFERENCES design_files(id) ON DELETE CASCADE, organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
 enabled boolean NOT NULL DEFAULT true, updated_at timestamptz NOT NULL DEFAULT now()
);
COMMIT;

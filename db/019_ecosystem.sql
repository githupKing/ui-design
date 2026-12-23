BEGIN;
CREATE TABLE IF NOT EXISTS organization_webhooks (
 id uuid PRIMARY KEY, organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE, name text NOT NULL, url text NOT NULL,
 events jsonb NOT NULL, enabled boolean NOT NULL DEFAULT false, secret_cipher bytea NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS webhook_deliveries (
 id uuid PRIMARY KEY, webhook_id uuid NOT NULL REFERENCES organization_webhooks(id) ON DELETE CASCADE, payload jsonb NOT NULL,
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','delivered','failed','cancelled')), attempts int NOT NULL DEFAULT 0,
 next_at timestamptz NOT NULL DEFAULT now(), lease_until timestamptz, lease_token uuid, last_status int NOT NULL DEFAULT 0,
 created_at timestamptz NOT NULL DEFAULT now(), delivered_at timestamptz
);
CREATE INDEX IF NOT EXISTS webhook_due ON webhook_deliveries(next_at) WHERE status='pending';
CREATE INDEX IF NOT EXISTS webhook_history ON webhook_deliveries(webhook_id,created_at DESC);
CREATE TABLE IF NOT EXISTS design_plugins (
 id uuid PRIMARY KEY, owner_id uuid NOT NULL REFERENCES app_users(id), organization_id uuid REFERENCES organizations(id), name text NOT NULL,
 description text NOT NULL DEFAULT '', scope text NOT NULL DEFAULT 'private' CHECK(scope IN ('private','organization','public')),
 current_version bigint NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS plugin_versions (
 plugin_id uuid NOT NULL REFERENCES design_plugins(id) ON DELETE CASCADE, version bigint NOT NULL, source text NOT NULL, permissions jsonb NOT NULL,
 content_hash text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(plugin_id,version)
);
CREATE TABLE IF NOT EXISTS plugin_installs (
 user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE, plugin_id uuid NOT NULL REFERENCES design_plugins(id) ON DELETE CASCADE,
 version bigint NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(user_id,plugin_id), FOREIGN KEY(plugin_id,version) REFERENCES plugin_versions(plugin_id,version)
);
CREATE TABLE IF NOT EXISTS community_resources (
 id uuid PRIMARY KEY, owner_id uuid NOT NULL REFERENCES app_users(id), file_id uuid NOT NULL REFERENCES design_files(id) ON DELETE CASCADE,
 title text NOT NULL, description text NOT NULL DEFAULT '', license text NOT NULL DEFAULT 'CC-BY-4.0', thumbnail text NOT NULL DEFAULT '', tags jsonb NOT NULL DEFAULT '[]', version bigint NOT NULL, scene jsonb NOT NULL,
 published boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE(file_id)
);
CREATE INDEX IF NOT EXISTS community_catalog ON community_resources(updated_at DESC) WHERE published=true;
COMMIT;

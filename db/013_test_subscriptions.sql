BEGIN;
-- Explicitly enabled, operator-only test entitlements. Never payment records.
CREATE TABLE IF NOT EXISTS test_subscriptions (
 user_id uuid PRIMARY KEY REFERENCES app_users(id) ON DELETE CASCADE,
 plan varchar(16) NOT NULL CHECK(plan IN ('personal','company')),
 client_request_id uuid NOT NULL,
 created_at timestamptz NOT NULL,
 expires_at timestamptz NOT NULL,
 CHECK(expires_at > created_at)
);
COMMIT;

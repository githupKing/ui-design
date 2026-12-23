BEGIN;
ALTER TABLE plugin_audit_events DROP CONSTRAINT IF EXISTS plugin_audit_events_action_check;
ALTER TABLE plugin_audit_events ADD CONSTRAINT plugin_audit_events_action_check CHECK(action IN ('publish','withdraw','install','uninstall'));
COMMIT;

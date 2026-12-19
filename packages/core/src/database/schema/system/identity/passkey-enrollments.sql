CREATE TABLE system_passkey_enrollments (
  id TEXT PRIMARY KEY NOT NULL,
  account_id TEXT NOT NULL REFERENCES system_accounts(id) ON DELETE RESTRICT,
  identity_id TEXT NOT NULL REFERENCES system_identity_bindings(id) ON DELETE RESTRICT,
  token_hash TEXT NOT NULL UNIQUE CHECK (
    length(token_hash) = 64 AND token_hash NOT GLOB '*[^0-9a-f]*'
  ),
  reason TEXT NOT NULL CHECK (reason IN ('bootstrap', 'provisioning', 'reissue', 'recovery')),
  issued_by_account_id TEXT REFERENCES system_accounts(id) ON DELETE RESTRICT,
  created_at INTEGER NOT NULL CHECK (created_at >= 0),
  expires_at INTEGER NOT NULL CHECK (expires_at > created_at),
  consumed_at INTEGER CHECK (
    consumed_at IS NULL OR (consumed_at >= created_at AND consumed_at < expires_at)
  ),
  revoked_at INTEGER CHECK (revoked_at IS NULL OR revoked_at >= created_at),
  CHECK (consumed_at IS NULL OR revoked_at IS NULL),
  CHECK ((reason IN ('bootstrap', 'recovery')) = (issued_by_account_id IS NULL)),
  CHECK (length(id) = 36 AND id NOT GLOB '*[^0-9a-f-]*' AND substr(id, 9, 1) = '-' AND substr(id, 14, 1) = '-' AND substr(id, 19, 1) = '-' AND substr(id, 24, 1) = '-' AND length(replace(id, '-', '')) = 32 AND substr(id, 15, 1) GLOB '[1-8]' AND substr(id, 20, 1) GLOB '[89ab]')
);
CREATE INDEX system_passkey_enrollments_account_idx
  ON system_passkey_enrollments (account_id, expires_at);
/* DDL-only test harnesses skip compound triggers. Full migration loaders apply this statement. */
CREATE TRIGGER system_passkey_enrollments_identity_guard
BEFORE INSERT ON system_passkey_enrollments
WHEN NOT EXISTS (
  SELECT 1 FROM system_identity_bindings
  WHERE id = NEW.identity_id AND account_id = NEW.account_id
    AND provider = 'passkey' AND revoked_at IS NULL
)
BEGIN
  SELECT RAISE(ABORT, 'passkey enrollment requires an active passkey identity');
END;
/* DDL-only test harnesses skip compound triggers. Full migration loaders apply this statement. */
CREATE TRIGGER system_passkey_enrollments_monotonic_update
BEFORE UPDATE ON system_passkey_enrollments
WHEN NEW.id IS NOT OLD.id
  OR NEW.account_id IS NOT OLD.account_id
  OR NEW.identity_id IS NOT OLD.identity_id
  OR NEW.token_hash IS NOT OLD.token_hash
  OR NEW.reason IS NOT OLD.reason
  OR NEW.issued_by_account_id IS NOT OLD.issued_by_account_id
  OR NEW.created_at IS NOT OLD.created_at
  OR NEW.expires_at IS NOT OLD.expires_at
  OR (OLD.consumed_at IS NOT NULL AND NEW.consumed_at IS NOT OLD.consumed_at)
  OR (OLD.revoked_at IS NOT NULL AND NEW.revoked_at IS NOT OLD.revoked_at)
BEGIN
  SELECT RAISE(ABORT, 'passkey enrollment update is not monotonic');
END;
/* DDL-only test harnesses skip compound triggers. Full migration loaders apply this statement. */
CREATE TRIGGER system_passkey_enrollments_no_delete
BEFORE DELETE ON system_passkey_enrollments
BEGIN
  SELECT RAISE(ABORT, 'passkey enrollments are retained');
END;

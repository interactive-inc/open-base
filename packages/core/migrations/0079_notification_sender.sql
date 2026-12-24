-- 通知に送り主を足し、本文の上限を20,000字にし、使っていない action_url を消す。表の制約と列を替えるので、通知の三つの表を
-- 作り直す。届いた順（rowid）を保って写し、参照している側の表から先に落とすので、写した行は連鎖して消えない。
CREATE TABLE system_notification_messages_next (
  id TEXT PRIMARY KEY NOT NULL,
  kind TEXT NOT NULL CHECK (length(kind) BETWEEN 3 AND 100),
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  body TEXT CHECK (body IS NULL OR length(body) BETWEEN 1 AND 20000),
  source_type TEXT CHECK (source_type IS NULL OR length(source_type) BETWEEN 3 AND 100),
  source_id TEXT CHECK (source_id IS NULL OR length(source_id) BETWEEN 1 AND 512),
  action_type TEXT CHECK (action_type IS NULL OR length(action_type) BETWEEN 3 AND 100),
  action_id TEXT CHECK (action_id IS NULL OR length(action_id) BETWEEN 1 AND 512),
  priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high', 'critical')),
  sender_account_id TEXT REFERENCES system_accounts(id) ON DELETE RESTRICT,
  sender_label TEXT CHECK (sender_label IS NULL OR length(sender_label) BETWEEN 1 AND 512),
  dedupe_key TEXT,
  created_at INTEGER NOT NULL,
  CHECK ((source_type IS NULL) = (source_id IS NULL)),
  CHECK ((action_type IS NULL) = (action_id IS NULL)),
  CHECK (length(id) = 36 AND id NOT GLOB '*[^0-9a-f-]*' AND substr(id, 9, 1) = '-' AND substr(id, 14, 1) = '-' AND substr(id, 19, 1) = '-' AND substr(id, 24, 1) = '-' AND length(replace(id, '-', '')) = 32 AND substr(id, 15, 1) GLOB '[1-8]' AND substr(id, 20, 1) GLOB '[89ab]')
);
--> statement-breakpoint
INSERT INTO system_notification_messages_next (
  id, kind, title, body, source_type, source_id, action_type, action_id, priority, dedupe_key, created_at
)
SELECT
  id, kind, title, body, source_type, source_id, action_type, action_id, priority, dedupe_key, created_at
FROM system_notification_messages ORDER BY rowid;
--> statement-breakpoint
CREATE TABLE system_notification_resource_scopes_next (
  message_id TEXT PRIMARY KEY NOT NULL REFERENCES system_notification_messages_next(id) ON DELETE CASCADE,
  resource_type TEXT NOT NULL CHECK (length(resource_type) BETWEEN 3 AND 100),
  resource_id TEXT NOT NULL CHECK (length(resource_id) BETWEEN 1 AND 512)
);
--> statement-breakpoint
INSERT INTO system_notification_resource_scopes_next (message_id, resource_type, resource_id)
SELECT message_id, resource_type, resource_id FROM system_notification_resource_scopes ORDER BY rowid;
--> statement-breakpoint
CREATE TABLE system_notification_deliveries_next (
  id TEXT PRIMARY KEY NOT NULL,
  message_id TEXT NOT NULL REFERENCES system_notification_messages_next(id) ON DELETE RESTRICT,
  recipient_account_id TEXT NOT NULL REFERENCES system_accounts(id) ON DELETE RESTRICT,
  delivered_at INTEGER NOT NULL,
  read_at INTEGER CHECK (read_at IS NULL OR read_at >= delivered_at),
  dismissed_at INTEGER CHECK (dismissed_at IS NULL OR dismissed_at >= delivered_at),
  CHECK (length(id) = 36 AND id NOT GLOB '*[^0-9a-f-]*' AND substr(id, 9, 1) = '-' AND substr(id, 14, 1) = '-' AND substr(id, 19, 1) = '-' AND substr(id, 24, 1) = '-' AND length(replace(id, '-', '')) = 32 AND substr(id, 15, 1) GLOB '[1-8]' AND substr(id, 20, 1) GLOB '[89ab]')
);
--> statement-breakpoint
INSERT INTO system_notification_deliveries_next (
  id, message_id, recipient_account_id, delivered_at, read_at, dismissed_at
)
SELECT id, message_id, recipient_account_id, delivered_at, read_at, dismissed_at
FROM system_notification_deliveries ORDER BY rowid;
--> statement-breakpoint
DROP TABLE system_notification_deliveries;
--> statement-breakpoint
DROP TABLE system_notification_resource_scopes;
--> statement-breakpoint
DROP TABLE system_notification_messages;
--> statement-breakpoint
ALTER TABLE system_notification_messages_next RENAME TO system_notification_messages;
--> statement-breakpoint
ALTER TABLE system_notification_resource_scopes_next RENAME TO system_notification_resource_scopes;
--> statement-breakpoint
ALTER TABLE system_notification_deliveries_next RENAME TO system_notification_deliveries;
--> statement-breakpoint
CREATE UNIQUE INDEX system_notification_messages_dedupe_key_uniq
  ON system_notification_messages (dedupe_key);
--> statement-breakpoint
CREATE INDEX system_notification_messages_priority_idx
  ON system_notification_messages (priority, created_at);
--> statement-breakpoint
CREATE INDEX system_notification_messages_source_idx
  ON system_notification_messages (source_type, source_id);
--> statement-breakpoint
CREATE INDEX system_notification_resource_scopes_resource_idx
  ON system_notification_resource_scopes (resource_type, resource_id, message_id);
--> statement-breakpoint
CREATE UNIQUE INDEX system_notification_deliveries_message_account_uniq
  ON system_notification_deliveries (message_id, recipient_account_id);
--> statement-breakpoint
-- 一覧は新しく届いた順、同じ時刻は識別子の順に並べる。
CREATE INDEX system_notification_deliveries_account_idx
  ON system_notification_deliveries (recipient_account_id, delivered_at, id);
--> statement-breakpoint
CREATE INDEX system_notification_deliveries_unread_idx
  ON system_notification_deliveries (recipient_account_id, delivered_at)
  WHERE read_at IS NULL AND dismissed_at IS NULL;
--> statement-breakpoint
CREATE TRIGGER system_notification_messages_prevent_update
BEFORE UPDATE ON system_notification_messages
BEGIN SELECT RAISE(ABORT, 'notification message is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER system_notification_messages_prevent_delete
BEFORE DELETE ON system_notification_messages
BEGIN SELECT RAISE(ABORT, 'notification message is immutable'); END;
--> statement-breakpoint
CREATE TRIGGER system_notification_deliveries_monotonic_read
BEFORE UPDATE ON system_notification_deliveries
WHEN NEW.id IS NOT OLD.id
  OR NEW.message_id IS NOT OLD.message_id
  OR NEW.recipient_account_id IS NOT OLD.recipient_account_id
  OR NEW.delivered_at IS NOT OLD.delivered_at
  OR (OLD.read_at IS NOT NULL AND NEW.read_at IS NOT OLD.read_at)
  OR (OLD.dismissed_at IS NOT NULL AND NEW.dismissed_at IS NOT OLD.dismissed_at)
  OR (OLD.dismissed_at IS NOT NULL AND NEW.read_at IS NOT OLD.read_at)
BEGIN SELECT RAISE(ABORT, 'notification delivery is immutable except first read and dismiss'); END;

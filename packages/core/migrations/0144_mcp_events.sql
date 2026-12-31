CREATE TABLE system_mcp_event_subscriptions (
  id TEXT PRIMARY KEY NOT NULL,
  account_id TEXT NOT NULL REFERENCES system_accounts(id) ON DELETE RESTRICT,
  event_name TEXT NOT NULL,
  envelope TEXT NOT NULL CHECK (json_valid(envelope)),
  expires_at INTEGER NOT NULL,
  cursor INTEGER NOT NULL CHECK (cursor >= 0),
  generation INTEGER NOT NULL CHECK (generation >= 1),
  next_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL CHECK (attempts >= 0),
  lease TEXT,
  lease_until INTEGER,
  status TEXT NOT NULL CHECK (status IN ('active','stopped'))
);
--> statement-breakpoint
CREATE INDEX system_mcp_event_subscriptions_due_idx ON system_mcp_event_subscriptions(status, next_at);
--> statement-breakpoint
CREATE TABLE task_mcp_events (
  position INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  revision_id TEXT NOT NULL UNIQUE,
  action TEXT NOT NULL,
  accountable_account_id TEXT NOT NULL,
  assignee_account_id TEXT NOT NULL,
  occurred_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX task_mcp_events_assignee_idx ON task_mcp_events(action, assignee_account_id, position);
--> statement-breakpoint
CREATE INDEX task_mcp_events_accountable_idx ON task_mcp_events(action, accountable_account_id, position);
--> statement-breakpoint
CREATE INDEX task_mcp_events_task_idx ON task_mcp_events(task_id);
--> statement-breakpoint
CREATE TRIGGER task_mcp_events_record AFTER INSERT ON task_revisions
WHEN NEW.action IN ('create','accept','submit','approve','return','cancel')
BEGIN
  INSERT INTO task_mcp_events(task_id,revision,revision_id,action,accountable_account_id,assignee_account_id,occurred_at)
  VALUES(NEW.work_item_id,NEW.revision,NEW.id,NEW.action,NEW.accountable_account_id,NEW.assignee_account_id,NEW.recorded_at);
END;
--> statement-breakpoint
CREATE TRIGGER task_mcp_events_forget AFTER DELETE ON tasks
BEGIN
  DELETE FROM task_mcp_events WHERE task_id=OLD.id;
END;

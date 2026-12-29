CREATE TABLE system_notification_emails (
  delivery_id TEXT PRIMARY KEY NOT NULL REFERENCES system_notification_deliveries(id) ON DELETE RESTRICT,
  claimed_at INTEGER NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('sending','accepted','unknown'))
);
--> statement-breakpoint
CREATE INDEX system_notification_deliveries_email_idx
  ON system_notification_deliveries(delivered_at, id)
  WHERE read_at IS NULL AND dismissed_at IS NULL;

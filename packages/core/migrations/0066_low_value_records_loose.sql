-- 社内告知、会社目標と指標、称賛、育成の記録を、低い危険度の記録として訂正と削除をできるようにする。
-- 版の上書きは引き続き拒否する。消したことは監査イベントに残す。参照が残る記録は削除を拒否する。
DROP TRIGGER announcement_revision_no_delete;
--> statement-breakpoint
DROP TRIGGER announcement_acknowledgment_no_delete;
--> statement-breakpoint
DROP TRIGGER announcement_reminder_no_delete;
--> statement-breakpoint
CREATE TABLE announcement_reminders_next (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
  announcement_id TEXT NOT NULL,
  content_revision INTEGER NOT NULL,
  actor_account_id TEXT NOT NULL REFERENCES system_accounts(id) ON DELETE RESTRICT,
  request_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) = 36),
  sent_at TEXT NOT NULL,
  reason TEXT CHECK (reason IS NULL OR length(reason) BETWEEN 1 AND 1000),
  recipients_json TEXT NOT NULL CHECK (
    json_valid(recipients_json) AND json_type(recipients_json) = 'array'
    AND json_array_length(recipients_json) BETWEEN 1 AND 1000
  ),
  UNIQUE (actor_account_id, idempotency_key),
  FOREIGN KEY (announcement_id, content_revision) REFERENCES announcement_revisions(record_id, revision)
);
--> statement-breakpoint
INSERT INTO announcement_reminders_next
SELECT id, announcement_id, content_revision, actor_account_id, request_id, idempotency_key, sent_at, reason, recipients_json
FROM announcement_reminders;
--> statement-breakpoint
DROP TABLE announcement_reminders;
--> statement-breakpoint
ALTER TABLE announcement_reminders_next RENAME TO announcement_reminders;
--> statement-breakpoint
CREATE INDEX announcement_reminder_announcement ON announcement_reminders(announcement_id);
--> statement-breakpoint
CREATE TRIGGER announcement_reminder_current BEFORE INSERT ON announcement_reminders
WHEN NOT EXISTS (
  SELECT 1 FROM announcement_revisions head
  WHERE head.record_id = NEW.announcement_id
    AND head.revision = (SELECT max(revision) FROM announcement_revisions x WHERE x.record_id = NEW.announcement_id)
    AND json_extract(head.snapshot_json, '$.status') = 'published'
    AND json_extract(head.snapshot_json, '$.requires_acknowledgment') = 1
    AND json_extract(head.snapshot_json, '$.content_revision') = NEW.content_revision
)
BEGIN SELECT raise(ABORT, 'announcement_reminder_rejected'); END;
--> statement-breakpoint
CREATE TRIGGER announcement_reminder_no_update BEFORE UPDATE ON announcement_reminders
BEGIN SELECT raise(ABORT, 'announcement_reminder_immutable'); END;
--> statement-breakpoint
DROP TRIGGER objective_no_delete;
--> statement-breakpoint
CREATE TRIGGER objective_no_delete BEFORE DELETE ON objective_revisions
WHEN EXISTS (
  SELECT 1 FROM objective_revisions child
  WHERE json_extract(child.snapshot_json, '$.parent.id') = OLD.record_id
    AND child.record_id IS NOT OLD.record_id
    AND child.revision = (SELECT max(head.revision) FROM objective_revisions head WHERE head.record_id = child.record_id)
) OR EXISTS (
  SELECT 1 FROM objective_indicator_revisions indicator
  WHERE json_extract(indicator.snapshot_json, '$.objective_id') = OLD.record_id
) OR EXISTS (
  SELECT 1 FROM objective_measurement_revisions measurement
  WHERE json_extract(measurement.snapshot_json, '$.objective_id') = OLD.record_id
)
BEGIN SELECT raise(ABORT, 'catalog_revision_retained:objective_referenced'); END;
--> statement-breakpoint
DROP TRIGGER objective_indicator_no_delete;
--> statement-breakpoint
CREATE TRIGGER objective_indicator_no_delete BEFORE DELETE ON objective_indicator_revisions
WHEN EXISTS (
  SELECT 1 FROM objective_measurement_revisions measurement
  WHERE json_extract(measurement.snapshot_json, '$.indicator_id') = OLD.record_id
)
BEGIN SELECT raise(ABORT, 'catalog_revision_retained:objective_indicator_referenced'); END;
--> statement-breakpoint
DROP TRIGGER objective_measurement_no_delete;
--> statement-breakpoint
DROP TRIGGER recognition_catalog_no_delete;
--> statement-breakpoint
DROP TRIGGER development_catalog_no_delete;

CREATE TABLE new_announcement_acknowledgments (
  announcement_id TEXT NOT NULL,
  content_revision INTEGER NOT NULL,
  employee_id TEXT NOT NULL CHECK (length(employee_id) BETWEEN 1 AND 128 AND employee_id NOT GLOB ('*[' || char(9,45,13,32,160,5760,8192,45,8202,8232,8233,8239,8287,12288,65279) || ']*')),
  actor_account_id TEXT NOT NULL REFERENCES system_accounts(id) ON DELETE RESTRICT,
  request_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) = 36),
  acknowledged_at TEXT NOT NULL,
  PRIMARY KEY (announcement_id, content_revision, employee_id),
  UNIQUE (actor_account_id, idempotency_key),
  FOREIGN KEY (announcement_id, content_revision) REFERENCES announcement_revisions(record_id, revision)
);
--> statement-breakpoint
INSERT INTO new_announcement_acknowledgments SELECT * FROM announcement_acknowledgments;
--> statement-breakpoint
DROP TABLE announcement_acknowledgments;
--> statement-breakpoint
ALTER TABLE new_announcement_acknowledgments RENAME TO announcement_acknowledgments;
--> statement-breakpoint
CREATE TRIGGER announcement_acknowledgment_current BEFORE INSERT ON announcement_acknowledgments
WHEN NOT EXISTS (
  SELECT 1 FROM announcement_revisions head
  WHERE head.record_id = NEW.announcement_id
    AND head.revision = (SELECT max(revision) FROM announcement_revisions x WHERE x.record_id = NEW.announcement_id)
    AND json_extract(head.snapshot_json, '$.status') = 'published'
    AND json_extract(head.snapshot_json, '$.requires_acknowledgment') = 1
    AND json_extract(head.snapshot_json, '$.content_revision') = NEW.content_revision
    AND EXISTS (
      SELECT 1 FROM json_each(head.snapshot_json, '$.recipients') recipient
      WHERE json_extract(recipient.value, '$.employee_id') = NEW.employee_id
    )
)
BEGIN SELECT raise(ABORT, 'announcement_acknowledgment_rejected'); END;
--> statement-breakpoint
CREATE TRIGGER announcement_acknowledgment_no_update BEFORE UPDATE ON announcement_acknowledgments
BEGIN SELECT raise(ABORT, 'announcement_acknowledgment_immutable'); END;

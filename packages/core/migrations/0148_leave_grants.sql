CREATE TABLE leave_grant_revisions (
  record_id TEXT NOT NULL CHECK (length(record_id) = 36),
  revision INTEGER NOT NULL CHECK (revision > 0),
  actor_account_id TEXT NOT NULL REFERENCES system_accounts(id) ON DELETE RESTRICT,
  request_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) = 36),
  recorded_at TEXT NOT NULL,
  snapshot_json TEXT NOT NULL CHECK (json_valid(snapshot_json)),
  PRIMARY KEY (record_id, revision),
  UNIQUE (actor_account_id, idempotency_key),
  CHECK (json_extract(snapshot_json, '$.id') IS record_id),
  CHECK (json_extract(snapshot_json, '$.expected_revision') IS revision - 1)
);
--> statement-breakpoint
CREATE TRIGGER leave_grant_append BEFORE INSERT ON leave_grant_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM leave_grant_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER leave_grant_no_update BEFORE UPDATE ON leave_grant_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER leave_grant_no_delete BEFORE DELETE ON leave_grant_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE INDEX leave_grant_employee ON leave_grant_revisions(json_extract(snapshot_json, '$.employee_id'), record_id, revision);
--> statement-breakpoint
CREATE INDEX leave_deductions ON leave_catalog_revisions(json_extract(snapshot_json, '$.command.deduction.grant_id'), record_id, revision)
  WHERE json_extract(snapshot_json, '$.command.deduction.grant_id') IS NOT NULL;

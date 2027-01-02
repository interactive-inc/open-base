CREATE TABLE working_time_notice_revisions (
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
  CHECK (json_extract(snapshot_json, '$.expected_revision') IS revision - 1),
  CHECK (json_extract(snapshot_json, '$.status') IN ('recorded','voided')),
  CHECK (json_array_length(snapshot_json, '$.shifts') > 0)
);
--> statement-breakpoint
CREATE INDEX working_time_notice_month ON working_time_notice_revisions (
  json_extract(snapshot_json, '$.employee_id'), json_extract(snapshot_json, '$.month')
);
--> statement-breakpoint
CREATE TRIGGER working_time_notice_append BEFORE INSERT ON working_time_notice_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM working_time_notice_revisions WHERE record_id=NEW.record_id),0)+1
 OR (NEW.revision=1 AND EXISTS (
   SELECT 1 FROM working_time_notice_revisions n
   WHERE json_extract(n.snapshot_json,'$.employee_id')=json_extract(NEW.snapshot_json,'$.employee_id')
    AND json_extract(n.snapshot_json,'$.month')=json_extract(NEW.snapshot_json,'$.month')
    AND json_extract(n.snapshot_json,'$.status')='recorded'
    AND n.revision=(SELECT max(revision) FROM working_time_notice_revisions WHERE record_id=n.record_id)
 ))
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER working_time_notice_no_update BEFORE UPDATE ON working_time_notice_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER working_time_notice_no_delete BEFORE DELETE ON working_time_notice_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;

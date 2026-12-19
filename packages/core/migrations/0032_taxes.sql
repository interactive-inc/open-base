CREATE TABLE tax_profile_revisions (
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
  CHECK (json_extract(snapshot_json, '$.status') IN ('active', 'voided')),
  CHECK (json_extract(snapshot_json, '$.subject_key') = 'self' OR json_extract(snapshot_json, '$.subject_key') = 'counterparty:' || json_extract(snapshot_json, '$.subject.counterparty_id')),
  CHECK (json_extract(snapshot_json, '$.subject_key') != 'self' OR json_extract(snapshot_json, '$.subject.type') = 'self'),
  CHECK (json_extract(snapshot_json, '$.subject_key') = 'self' OR json_extract(snapshot_json, '$.invoice_rounding') IS NULL),
  CHECK (revision = 1 OR json_extract(snapshot_json, '$.change.type') != 'registered'),
  CHECK (revision > 1 OR json_extract(snapshot_json, '$.change.type') = 'registered')
);
--> statement-breakpoint
CREATE TRIGGER tax_profile_append BEFORE INSERT ON tax_profile_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM tax_profile_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER tax_profile_subject_fixed BEFORE INSERT ON tax_profile_revisions
WHEN NEW.revision > 1 AND json_extract(NEW.snapshot_json, '$.subject_key') IS NOT (
  SELECT json_extract(snapshot_json, '$.subject_key') FROM tax_profile_revisions
  WHERE record_id = NEW.record_id AND revision = 1
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:tax_profile_subject_fixed'); END;
--> statement-breakpoint
CREATE TRIGGER tax_profile_subject_unique BEFORE INSERT ON tax_profile_revisions
WHEN NEW.revision = 1 AND EXISTS (
  SELECT 1 FROM tax_profile_revisions other
  WHERE other.record_id != NEW.record_id
    AND json_extract(other.snapshot_json, '$.subject_key') = json_extract(NEW.snapshot_json, '$.subject_key')
    AND other.revision = (SELECT max(revision) FROM tax_profile_revisions WHERE record_id = other.record_id)
    AND json_extract(other.snapshot_json, '$.status') != 'voided'
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:tax_profile_subject_taken'); END;
--> statement-breakpoint
CREATE TRIGGER tax_profile_voided_final BEFORE INSERT ON tax_profile_revisions
WHEN EXISTS (
  SELECT 1 FROM tax_profile_revisions
  WHERE record_id = NEW.record_id AND json_extract(snapshot_json, '$.status') = 'voided'
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:tax_profile_voided'); END;
--> statement-breakpoint
CREATE TRIGGER tax_profile_no_update BEFORE UPDATE ON tax_profile_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER tax_profile_no_delete BEFORE DELETE ON tax_profile_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE INDEX tax_profile_subject ON tax_profile_revisions(json_extract(snapshot_json, '$.subject_key'));
--> statement-breakpoint
INSERT OR IGNORE INTO system_iam_role_permissions (role_id, permission_key)
SELECT id, permission_key FROM system_iam_roles
CROSS JOIN (SELECT 'tax:read' AS permission_key UNION ALL SELECT 'tax:write')
WHERE key = 'company:root';

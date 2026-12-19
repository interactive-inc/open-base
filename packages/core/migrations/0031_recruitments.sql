CREATE TABLE recruitment_posting_revisions (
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
  CHECK (json_extract(snapshot_json, '$.status') IN ('open', 'closed')),
  CHECK (json_type(snapshot_json, '$.selectors') = 'array' AND json_array_length(snapshot_json, '$.selectors') > 0),
  CHECK (json_extract(snapshot_json, '$.retention_days') BETWEEN 1 AND 3650),
  CHECK (revision = 1 OR json_extract(snapshot_json, '$.change.type') != 'opened'),
  CHECK (revision > 1 OR json_extract(snapshot_json, '$.change.type') = 'opened')
);
--> statement-breakpoint
CREATE TRIGGER recruitment_posting_append BEFORE INSERT ON recruitment_posting_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM recruitment_posting_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER recruitment_posting_no_update BEFORE UPDATE ON recruitment_posting_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER recruitment_posting_no_delete BEFORE DELETE ON recruitment_posting_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TABLE recruitment_erasures (
  candidate_id TEXT PRIMARY KEY CHECK (length(candidate_id) = 36),
  actor_account_id TEXT NOT NULL REFERENCES system_accounts(id) ON DELETE RESTRICT,
  request_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) = 36),
  erased_at TEXT NOT NULL,
  basis TEXT NOT NULL CHECK (basis IN ('retention_expired', 'candidate_request')),
  application_ids_json TEXT NOT NULL CHECK (json_valid(application_ids_json) AND json_type(application_ids_json) = 'array' AND json_array_length(application_ids_json) > 0),
  UNIQUE (actor_account_id, idempotency_key)
);
--> statement-breakpoint
CREATE TRIGGER recruitment_erasure_no_update BEFORE UPDATE ON recruitment_erasures
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER recruitment_erasure_no_delete BEFORE DELETE ON recruitment_erasures
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TABLE recruitment_application_revisions (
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
  CHECK (length(json_extract(snapshot_json, '$.candidate_id')) = 36),
  CHECK (length(json_extract(snapshot_json, '$.posting_id')) = 36),
  CHECK (json_extract(snapshot_json, '$.status') IN ('screening', 'offer_proposed', 'offered', 'accepted', 'handed_over', 'rejected', 'declined', 'withdrawn', 'cancelled')),
  CHECK ((json_extract(snapshot_json, '$.status') IN ('rejected', 'declined', 'withdrawn', 'cancelled')) = (json_type(snapshot_json, '$.erase_due_on') = 'text')),
  CHECK (json_extract(snapshot_json, '$.status') != 'offered' OR json_type(snapshot_json, '$.approval') = 'object'),
  CHECK (revision = 1 OR json_extract(snapshot_json, '$.change.type') != 'applied'),
  CHECK (revision > 1 OR json_extract(snapshot_json, '$.change.type') = 'applied')
);
--> statement-breakpoint
CREATE TRIGGER recruitment_application_append BEFORE INSERT ON recruitment_application_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM recruitment_application_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER recruitment_application_fixed BEFORE INSERT ON recruitment_application_revisions
WHEN NEW.revision > 1 AND EXISTS (
  SELECT 1 FROM recruitment_application_revisions
  WHERE record_id = NEW.record_id AND revision = 1 AND (
    json_extract(snapshot_json, '$.candidate_id') IS NOT json_extract(NEW.snapshot_json, '$.candidate_id')
    OR json_extract(snapshot_json, '$.posting_id') IS NOT json_extract(NEW.snapshot_json, '$.posting_id')
    OR json_extract(snapshot_json, '$.posting_revision') IS NOT json_extract(NEW.snapshot_json, '$.posting_revision')
  )
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:recruitment_application_fixed'); END;
--> statement-breakpoint
CREATE TRIGGER recruitment_application_posting_exists BEFORE INSERT ON recruitment_application_revisions
WHEN NOT EXISTS (
  SELECT 1 FROM recruitment_posting_revisions
  WHERE record_id = json_extract(NEW.snapshot_json, '$.posting_id')
    AND revision = json_extract(NEW.snapshot_json, '$.posting_revision')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:recruitment_posting_missing'); END;
--> statement-breakpoint
CREATE TRIGGER recruitment_application_handed_over_final BEFORE INSERT ON recruitment_application_revisions
WHEN EXISTS (
  SELECT 1 FROM recruitment_application_revisions
  WHERE record_id = NEW.record_id AND json_extract(snapshot_json, '$.status') = 'handed_over'
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:recruitment_handed_over'); END;
--> statement-breakpoint
CREATE TRIGGER recruitment_application_not_erased BEFORE INSERT ON recruitment_application_revisions
WHEN EXISTS (
  SELECT 1 FROM recruitment_erasures WHERE candidate_id = json_extract(NEW.snapshot_json, '$.candidate_id')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:recruitment_candidate_erased'); END;
--> statement-breakpoint
CREATE TRIGGER recruitment_application_no_update BEFORE UPDATE ON recruitment_application_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER recruitment_application_erased_only BEFORE DELETE ON recruitment_application_revisions
WHEN NOT EXISTS (
  SELECT 1 FROM recruitment_erasures WHERE candidate_id = json_extract(OLD.snapshot_json, '$.candidate_id')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE INDEX recruitment_application_candidate ON recruitment_application_revisions(json_extract(snapshot_json, '$.candidate_id'));
--> statement-breakpoint
CREATE INDEX recruitment_application_posting ON recruitment_application_revisions(json_extract(snapshot_json, '$.posting_id'));
--> statement-breakpoint
CREATE UNIQUE INDEX recruitment_application_handover ON recruitment_application_revisions(json_extract(snapshot_json, '$.handover.employee_id'))
WHERE json_extract(snapshot_json, '$.change.type') = 'handed_over';
--> statement-breakpoint
INSERT OR IGNORE INTO system_iam_role_permissions (role_id, permission_key)
SELECT id, permission_key FROM system_iam_roles
CROSS JOIN (
  SELECT 'recruitment:read' AS permission_key
  UNION ALL SELECT 'recruitment:write'
  UNION ALL SELECT 'recruitment:erase'
)
WHERE key = 'company:root';

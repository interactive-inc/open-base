CREATE TABLE contract_catalog_revisions (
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
  CHECK (json_extract(snapshot_json, '$.status') IN ('active', 'terminated', 'voided')),
  CHECK (revision = 1 OR json_extract(snapshot_json, '$.change.type') != 'concluded'),
  CHECK (revision > 1 OR json_extract(snapshot_json, '$.change.type') = 'concluded')
);
--> statement-breakpoint
CREATE TRIGGER contract_catalog_append BEFORE INSERT ON contract_catalog_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM contract_catalog_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER contract_catalog_counterparty_fixed BEFORE INSERT ON contract_catalog_revisions
WHEN NEW.revision > 1 AND json_extract(NEW.snapshot_json, '$.counterparty_id') IS NOT (
  SELECT json_extract(snapshot_json, '$.counterparty_id') FROM contract_catalog_revisions
  WHERE record_id = NEW.record_id AND revision = 1
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:contract_counterparty_fixed'); END;
--> statement-breakpoint
CREATE TRIGGER contract_catalog_voided_final BEFORE INSERT ON contract_catalog_revisions
WHEN EXISTS (
  SELECT 1 FROM contract_catalog_revisions
  WHERE record_id = NEW.record_id AND json_extract(snapshot_json, '$.status') = 'voided'
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:contract_voided'); END;
--> statement-breakpoint
CREATE TRIGGER contract_catalog_no_update BEFORE UPDATE ON contract_catalog_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER contract_catalog_no_delete BEFORE DELETE ON contract_catalog_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE INDEX contract_deadline ON contract_catalog_revisions(json_extract(snapshot_json, '$.deadline_on'));
--> statement-breakpoint
INSERT OR IGNORE INTO system_iam_role_permissions (role_id, permission_key)
SELECT id, permission_key FROM system_iam_roles
CROSS JOIN (SELECT 'contract:read' AS permission_key UNION ALL SELECT 'contract:write')
WHERE key = 'company:root';

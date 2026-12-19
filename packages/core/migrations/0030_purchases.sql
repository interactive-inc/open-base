CREATE TABLE purchase_catalog_revisions (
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
  CHECK (json_extract(snapshot_json, '$.status') IN ('requested', 'ordered', 'received', 'redo', 'accepted', 'cancelled')),
  CHECK (revision = 1 OR json_extract(snapshot_json, '$.change.type') != 'requested'),
  CHECK (revision > 1 OR json_extract(snapshot_json, '$.change.type') = 'requested'),
  CHECK (json_extract(snapshot_json, '$.status') = 'requested' OR json_extract(snapshot_json, '$.status') = 'cancelled' OR json_type(snapshot_json, '$.approval') = 'object'),
  CHECK (coalesce(json_extract(snapshot_json, '$.notice.payment_method'), '') != 'promissory_note'),
  CHECK (coalesce(json_extract(snapshot_json, '$.payment.method'), '') != 'promissory_note')
);
--> statement-breakpoint
CREATE TRIGGER purchase_catalog_append BEFORE INSERT ON purchase_catalog_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM purchase_catalog_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER purchase_catalog_counterparty_fixed BEFORE INSERT ON purchase_catalog_revisions
WHEN NEW.revision > 1 AND json_extract(NEW.snapshot_json, '$.counterparty_id') IS NOT (
  SELECT json_extract(snapshot_json, '$.counterparty_id') FROM purchase_catalog_revisions
  WHERE record_id = NEW.record_id AND revision = 1
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:purchase_counterparty_fixed'); END;
--> statement-breakpoint
CREATE TRIGGER purchase_catalog_cancelled_final BEFORE INSERT ON purchase_catalog_revisions
WHEN EXISTS (
  SELECT 1 FROM purchase_catalog_revisions
  WHERE record_id = NEW.record_id AND json_extract(snapshot_json, '$.status') = 'cancelled'
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:purchase_cancelled'); END;
--> statement-breakpoint
CREATE TRIGGER purchase_catalog_no_update BEFORE UPDATE ON purchase_catalog_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER purchase_catalog_no_delete BEFORE DELETE ON purchase_catalog_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE INDEX purchase_payment_deadline ON purchase_catalog_revisions(json_extract(snapshot_json, '$.payment_deadline_on'));
--> statement-breakpoint
INSERT OR IGNORE INTO system_iam_role_permissions (role_id, permission_key)
SELECT id, permission_key FROM system_iam_roles
CROSS JOIN (SELECT 'purchase:read' AS permission_key UNION ALL SELECT 'purchase:write')
WHERE key = 'company:root';

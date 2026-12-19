CREATE TABLE order_catalog_revisions (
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
CREATE TRIGGER order_catalog_append BEFORE INSERT ON order_catalog_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM order_catalog_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER order_catalog_no_update BEFORE UPDATE ON order_catalog_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER order_catalog_no_delete BEFORE DELETE ON order_catalog_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
INSERT OR IGNORE INTO system_iam_role_permissions (role_id, permission_key)
SELECT id, permission_key FROM system_iam_roles
CROSS JOIN (SELECT 'order:read' AS permission_key UNION ALL SELECT 'order:write')
WHERE key = 'company:root';
--> statement-breakpoint
CREATE UNIQUE INDEX order_quotation_once ON order_catalog_revisions(json_extract(snapshot_json, '$.quotation_id')) WHERE revision = 1;
--> statement-breakpoint
CREATE UNIQUE INDEX order_decision_once ON order_catalog_revisions(json_extract(snapshot_json, '$.application_number')) WHERE revision = 1;
--> statement-breakpoint
CREATE INDEX project_order_line ON client_project_revisions(json_extract(snapshot_json,'$.allocation.order_id'),json_extract(snapshot_json,'$.allocation.line_number'));

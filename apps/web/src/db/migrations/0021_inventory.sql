CREATE TABLE booking_catalog_revisions (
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
CREATE TRIGGER booking_catalog_append BEFORE INSERT ON booking_catalog_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM booking_catalog_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER booking_catalog_no_update BEFORE UPDATE ON booking_catalog_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER booking_catalog_no_delete BEFORE DELETE ON booking_catalog_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
INSERT OR IGNORE INTO system_iam_role_permissions (role_id, permission_key)
SELECT id, permission_key FROM system_iam_roles
CROSS JOIN (SELECT 'booking:read' AS permission_key UNION ALL SELECT 'booking:write')
WHERE key = 'company:root';
--> statement-breakpoint
CREATE TABLE asset_catalog_revisions (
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
CREATE TRIGGER asset_catalog_append BEFORE INSERT ON asset_catalog_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM asset_catalog_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER asset_catalog_no_update BEFORE UPDATE ON asset_catalog_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER asset_catalog_no_delete BEFORE DELETE ON asset_catalog_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
INSERT OR IGNORE INTO system_iam_role_permissions (role_id, permission_key)
SELECT id, permission_key FROM system_iam_roles
CROSS JOIN (SELECT 'asset:read' AS permission_key UNION ALL SELECT 'asset:write')
WHERE key = 'company:root';
--> statement-breakpoint
CREATE UNIQUE INDEX asset_tag_once ON asset_catalog_revisions(json_extract(snapshot_json,'$.tag')) WHERE revision=1;
--> statement-breakpoint
CREATE INDEX booking_intervals ON booking_catalog_revisions(json_extract(snapshot_json,'$.facility_id'),revision,json_extract(snapshot_json,'$.ends_at'));
--> statement-breakpoint
CREATE TRIGGER booking_overlap BEFORE INSERT ON booking_catalog_revisions
WHEN NEW.revision=1 AND EXISTS(
SELECT 1 FROM booking_catalog_revisions b
WHERE json_extract(b.snapshot_json,'$.facility_id')=json_extract(NEW.snapshot_json,'$.facility_id')
AND b.revision=1
AND json_extract(b.snapshot_json,'$.ends_at')>json_extract(NEW.snapshot_json,'$.starts_at')
AND json_extract(b.snapshot_json,'$.starts_at')<json_extract(NEW.snapshot_json,'$.ends_at')
AND NOT EXISTS(SELECT 1 FROM booking_catalog_revisions c WHERE c.record_id=b.record_id AND c.revision=2)
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;

CREATE TABLE recognition_catalog_revisions (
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
CREATE TRIGGER recognition_catalog_append BEFORE INSERT ON recognition_catalog_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM recognition_catalog_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER recognition_catalog_no_update BEFORE UPDATE ON recognition_catalog_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER recognition_catalog_no_delete BEFORE DELETE ON recognition_catalog_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
INSERT OR IGNORE INTO system_iam_role_permissions (role_id, permission_key)
SELECT id, permission_key FROM system_iam_roles
CROSS JOIN (SELECT 'recognition:read' AS permission_key UNION ALL SELECT 'recognition:write')
WHERE key = 'company:root';
--> statement-breakpoint
CREATE INDEX recognition_period ON recognition_catalog_revisions(json_extract(snapshot_json,'$.sender_id'),json_extract(snapshot_json,'$.month'),revision);
--> statement-breakpoint
CREATE TRIGGER recognition_limit BEFORE INSERT ON recognition_catalog_revisions
WHEN NEW.revision=1 AND (
json_extract(NEW.snapshot_json,'$.sender_id') IS json_extract(NEW.snapshot_json,'$.recipient_id')
OR json_extract(NEW.snapshot_json,'$.month') IS NOT substr(NEW.recorded_at,1,7)
OR json_extract(NEW.snapshot_json,'$.points') + (
 SELECT coalesce(sum(json_extract(r.snapshot_json,'$.points')),0) FROM recognition_catalog_revisions r
 WHERE json_extract(r.snapshot_json,'$.sender_id')=json_extract(NEW.snapshot_json,'$.sender_id')
 AND json_extract(r.snapshot_json,'$.month')=json_extract(NEW.snapshot_json,'$.month') AND r.revision=1
 AND NOT EXISTS(SELECT 1 FROM recognition_catalog_revisions c WHERE c.record_id=r.record_id AND c.revision=2)
)>100)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER recognition_transition BEFORE INSERT ON recognition_catalog_revisions
WHEN NEW.revision NOT IN (1,2)
 OR json_type(NEW.snapshot_json,'$.points') IS NOT 'integer'
 OR json_extract(NEW.snapshot_json,'$.points') NOT BETWEEN 1 AND 100
 OR json_type(NEW.snapshot_json,'$.sender_id') IS NOT 'text'
 OR json_type(NEW.snapshot_json,'$.recipient_id') IS NOT 'text'
 OR (NEW.revision=1 AND json_extract(NEW.snapshot_json,'$.status') IS NOT 'given')
 OR (NEW.revision=2 AND (
   json_extract(NEW.snapshot_json,'$.status') IS NOT 'cancelled'
   OR NOT EXISTS (
     SELECT 1 FROM recognition_catalog_revisions p
     WHERE p.record_id=NEW.record_id AND p.revision=1
       AND json_extract(p.snapshot_json,'$.sender_id') IS json_extract(NEW.snapshot_json,'$.sender_id')
       AND json_extract(p.snapshot_json,'$.recipient_id') IS json_extract(NEW.snapshot_json,'$.recipient_id')
       AND json_extract(p.snapshot_json,'$.message') IS json_extract(NEW.snapshot_json,'$.message')
       AND json_extract(p.snapshot_json,'$.points') IS json_extract(NEW.snapshot_json,'$.points')
       AND json_extract(p.snapshot_json,'$.month') IS json_extract(NEW.snapshot_json,'$.month')
   )
 ))
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;

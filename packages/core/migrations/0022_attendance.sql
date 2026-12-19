CREATE TABLE shift_catalog_revisions (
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
CREATE TRIGGER shift_catalog_append BEFORE INSERT ON shift_catalog_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM shift_catalog_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER shift_catalog_no_update BEFORE UPDATE ON shift_catalog_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER shift_catalog_no_delete BEFORE DELETE ON shift_catalog_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
INSERT OR IGNORE INTO system_iam_role_permissions (role_id, permission_key)
SELECT id, permission_key FROM system_iam_roles
CROSS JOIN (SELECT 'shift:read' AS permission_key UNION ALL SELECT 'shift:write')
WHERE key = 'company:root';
--> statement-breakpoint
CREATE TABLE schedule_catalog_revisions (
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
CREATE TRIGGER schedule_catalog_append BEFORE INSERT ON schedule_catalog_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM schedule_catalog_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER schedule_catalog_no_update BEFORE UPDATE ON schedule_catalog_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER schedule_catalog_no_delete BEFORE DELETE ON schedule_catalog_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
INSERT OR IGNORE INTO system_iam_role_permissions (role_id, permission_key)
SELECT id, permission_key FROM system_iam_roles
CROSS JOIN (SELECT 'schedule:read' AS permission_key UNION ALL SELECT 'schedule:write')
WHERE key = 'company:root';
--> statement-breakpoint
CREATE TABLE leave_catalog_revisions (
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
CREATE TRIGGER leave_catalog_append BEFORE INSERT ON leave_catalog_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM leave_catalog_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER leave_catalog_no_update BEFORE UPDATE ON leave_catalog_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER leave_catalog_no_delete BEFORE DELETE ON leave_catalog_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
INSERT OR IGNORE INTO system_iam_role_permissions (role_id, permission_key)
SELECT id, permission_key FROM system_iam_roles
CROSS JOIN (SELECT 'leave:read' AS permission_key UNION ALL SELECT 'leave:write')
WHERE key = 'company:root';
--> statement-breakpoint
CREATE INDEX shift_employee_period ON shift_catalog_revisions(json_extract(snapshot_json,'$.employee_id'),json_extract(snapshot_json,'$.starts_at'));
--> statement-breakpoint
CREATE TRIGGER shift_no_overlap BEFORE INSERT ON shift_catalog_revisions
WHEN json_extract(NEW.snapshot_json,'$.starts_at') IS NOT NULL
 AND json_extract(NEW.snapshot_json,'$.status') NOT IN ('cancelled','void')
 AND EXISTS (
 SELECT 1 FROM shift_catalog_revisions p
 WHERE json_extract(p.snapshot_json,'$.employee_id')=json_extract(NEW.snapshot_json,'$.employee_id')
 AND p.record_id<>NEW.record_id
 AND json_extract(p.snapshot_json,'$.starts_at')<coalesce(json_extract(NEW.snapshot_json,'$.ends_at'),'~')
 AND coalesce(json_extract(p.snapshot_json,'$.ends_at'),'~')>json_extract(NEW.snapshot_json,'$.starts_at')
 AND json_extract(p.snapshot_json,'$.status') NOT IN ('cancelled','void')
 AND p.revision=(SELECT max(revision) FROM shift_catalog_revisions WHERE record_id=p.record_id))
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE UNIQUE INDEX shift_approval_once ON shift_catalog_revisions(json_extract(snapshot_json,'$.command.application_number')) WHERE json_extract(snapshot_json,'$.command.application_number') IS NOT NULL;
--> statement-breakpoint
CREATE INDEX schedule_employee_period ON schedule_catalog_revisions(json_extract(snapshot_json,'$.employee_id'),json_extract(snapshot_json,'$.starts_at'));
--> statement-breakpoint
CREATE TRIGGER schedule_no_overlap BEFORE INSERT ON schedule_catalog_revisions
WHEN json_extract(NEW.snapshot_json,'$.starts_at') IS NOT NULL
 AND json_extract(NEW.snapshot_json,'$.status') NOT IN ('cancelled','void')
 AND EXISTS (
 SELECT 1 FROM schedule_catalog_revisions p
 WHERE json_extract(p.snapshot_json,'$.employee_id')=json_extract(NEW.snapshot_json,'$.employee_id')
 AND p.record_id<>NEW.record_id
 AND json_extract(p.snapshot_json,'$.starts_at')<coalesce(json_extract(NEW.snapshot_json,'$.ends_at'),'~')
 AND coalesce(json_extract(p.snapshot_json,'$.ends_at'),'~')>json_extract(NEW.snapshot_json,'$.starts_at')
 AND json_extract(p.snapshot_json,'$.status') NOT IN ('cancelled','void')
 AND p.revision=(SELECT max(revision) FROM schedule_catalog_revisions WHERE record_id=p.record_id))
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE UNIQUE INDEX schedule_approval_once ON schedule_catalog_revisions(json_extract(snapshot_json,'$.command.application_number')) WHERE json_extract(snapshot_json,'$.command.application_number') IS NOT NULL;
--> statement-breakpoint
CREATE INDEX leave_employee_period ON leave_catalog_revisions(json_extract(snapshot_json,'$.employee_id'),json_extract(snapshot_json,'$.starts_at'));
--> statement-breakpoint
CREATE TRIGGER leave_no_overlap BEFORE INSERT ON leave_catalog_revisions
WHEN json_extract(NEW.snapshot_json,'$.starts_at') IS NOT NULL
 AND json_extract(NEW.snapshot_json,'$.status') NOT IN ('cancelled','void')
 AND EXISTS (
 SELECT 1 FROM leave_catalog_revisions p
 WHERE json_extract(p.snapshot_json,'$.employee_id')=json_extract(NEW.snapshot_json,'$.employee_id')
 AND p.record_id<>NEW.record_id
 AND json_extract(p.snapshot_json,'$.starts_at')<coalesce(json_extract(NEW.snapshot_json,'$.ends_at'),'~')
 AND coalesce(json_extract(p.snapshot_json,'$.ends_at'),'~')>json_extract(NEW.snapshot_json,'$.starts_at')
 AND json_extract(p.snapshot_json,'$.status') NOT IN ('cancelled','void')
 AND p.revision=(SELECT max(revision) FROM leave_catalog_revisions WHERE record_id=p.record_id))
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;

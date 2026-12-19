CREATE TABLE development_catalog_revisions (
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
CREATE TRIGGER development_catalog_append BEFORE INSERT ON development_catalog_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM development_catalog_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER development_catalog_no_update BEFORE UPDATE ON development_catalog_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER development_catalog_no_delete BEFORE DELETE ON development_catalog_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
INSERT OR IGNORE INTO system_iam_role_permissions (role_id, permission_key)
SELECT id, permission_key FROM system_iam_roles
CROSS JOIN (SELECT 'development:read' AS permission_key UNION ALL SELECT 'development:write')
WHERE key = 'company:root';
--> statement-breakpoint
CREATE TABLE meeting_catalog_revisions (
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
CREATE TRIGGER meeting_catalog_append BEFORE INSERT ON meeting_catalog_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM meeting_catalog_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER meeting_catalog_no_update BEFORE UPDATE ON meeting_catalog_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER meeting_catalog_no_delete BEFORE DELETE ON meeting_catalog_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
INSERT OR IGNORE INTO system_iam_role_permissions (role_id, permission_key)
SELECT id, permission_key FROM system_iam_roles
CROSS JOIN (SELECT 'meeting:read' AS permission_key UNION ALL SELECT 'meeting:write')
WHERE key = 'company:root';
--> statement-breakpoint
CREATE TABLE survey_catalog_revisions (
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
CREATE TRIGGER survey_catalog_append BEFORE INSERT ON survey_catalog_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM survey_catalog_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER survey_catalog_no_update BEFORE UPDATE ON survey_catalog_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER survey_catalog_no_delete BEFORE DELETE ON survey_catalog_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
INSERT OR IGNORE INTO system_iam_role_permissions (role_id, permission_key)
SELECT id, permission_key FROM system_iam_roles
CROSS JOIN (SELECT 'survey:read' AS permission_key UNION ALL SELECT 'survey:write')
WHERE key = 'company:root';
--> statement-breakpoint
CREATE TABLE response_catalog_revisions (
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
CREATE TRIGGER response_catalog_append BEFORE INSERT ON response_catalog_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM response_catalog_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER response_catalog_no_update BEFORE UPDATE ON response_catalog_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER response_catalog_no_delete BEFORE DELETE ON response_catalog_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
INSERT OR IGNORE INTO system_iam_role_permissions (role_id, permission_key)
SELECT id, permission_key FROM system_iam_roles
CROSS JOIN (SELECT 'response:read' AS permission_key UNION ALL SELECT 'response:write')
WHERE key = 'company:root';
--> statement-breakpoint
CREATE UNIQUE INDEX response_per_survey ON response_catalog_revisions(json_extract(snapshot_json,'$.survey_id'),json_extract(snapshot_json,'$.employee_id')) WHERE revision=1;
--> statement-breakpoint
CREATE INDEX development_employee ON development_catalog_revisions(json_extract(snapshot_json,'$.employee_id'),record_id,revision);
--> statement-breakpoint
CREATE INDEX meeting_employee ON meeting_catalog_revisions(json_extract(snapshot_json,'$.employee_id'),record_id,revision);
--> statement-breakpoint
CREATE INDEX survey_employee ON survey_catalog_revisions(json_extract(snapshot_json,'$.employee_id'),record_id,revision);
--> statement-breakpoint
CREATE INDEX response_employee ON response_catalog_revisions(json_extract(snapshot_json,'$.employee_id'),record_id,revision);

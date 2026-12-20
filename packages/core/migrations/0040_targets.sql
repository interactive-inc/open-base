CREATE TABLE target_revisions (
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
  CHECK (json_extract(snapshot_json, '$.status') IN ('active', 'cancelled')),
  CHECK (json_extract(snapshot_json, '$.action') IN ('register', 'amend', 'cancel')),
  CHECK ((revision = 1) = (json_extract(snapshot_json, '$.action') = 'register')),
  CHECK ((json_extract(snapshot_json, '$.status') = 'cancelled') = (json_extract(snapshot_json, '$.action') = 'cancel')),
  CHECK (json_extract(snapshot_json, '$.scope.kind') IN ('company', 'organization', 'employee')),
  CHECK (
    (json_extract(snapshot_json, '$.scope.kind') = 'organization') =
    (typeof(json_extract(snapshot_json, '$.scope.organization_id')) = 'text' AND length(json_extract(snapshot_json, '$.scope.organization_id')) = 36)
  ),
  CHECK (
    (json_extract(snapshot_json, '$.scope.kind') = 'employee') =
    (typeof(json_extract(snapshot_json, '$.scope.employee_id')) = 'text' AND length(json_extract(snapshot_json, '$.scope.employee_id')) = 36)
  ),
  CHECK (typeof(json_extract(snapshot_json, '$.owner_id')) = 'text' AND length(json_extract(snapshot_json, '$.owner_id')) = 36),
  CHECK (typeof(json_extract(snapshot_json, '$.created_by')) = 'text' AND length(json_extract(snapshot_json, '$.created_by')) = 36),
  CHECK (json_extract(snapshot_json, '$.starts_on') GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  CHECK (json_extract(snapshot_json, '$.ends_on') GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  CHECK (json_extract(snapshot_json, '$.starts_on') <= json_extract(snapshot_json, '$.ends_on')),
  CHECK (typeof(json_extract(snapshot_json, '$.amount_yen')) = 'integer' AND json_extract(snapshot_json, '$.amount_yen') >= 0),
  CHECK (json_type(snapshot_json, '$.visibility.viewer_ids') = 'array'),
  CHECK (json_type(snapshot_json, '$.objective') IN ('null', 'object'))
);
--> statement-breakpoint
CREATE TABLE target_probability_revisions (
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
  CHECK (json_extract(snapshot_json, '$.action') IN ('define', 'revise')),
  CHECK ((revision = 1) = (json_extract(snapshot_json, '$.action') = 'define')),
  CHECK (json_extract(snapshot_json, '$.starts_on') GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  CHECK (json_extract(snapshot_json, '$.ends_on') GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  CHECK (json_extract(snapshot_json, '$.starts_on') <= json_extract(snapshot_json, '$.ends_on')),
  CHECK (typeof(json_extract(snapshot_json, '$.rates.lead')) = 'integer' AND json_extract(snapshot_json, '$.rates.lead') BETWEEN 0 AND 100),
  CHECK (typeof(json_extract(snapshot_json, '$.rates.qualified')) = 'integer' AND json_extract(snapshot_json, '$.rates.qualified') BETWEEN 0 AND 100),
  CHECK (typeof(json_extract(snapshot_json, '$.rates.negotiating')) = 'integer' AND json_extract(snapshot_json, '$.rates.negotiating') BETWEEN 0 AND 100)
);
--> statement-breakpoint
CREATE TABLE target_snapshot_revisions (
  record_id TEXT NOT NULL CHECK (length(record_id) = 36),
  revision INTEGER NOT NULL CHECK (revision = 1),
  actor_account_id TEXT NOT NULL REFERENCES system_accounts(id) ON DELETE RESTRICT,
  request_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) = 36),
  recorded_at TEXT NOT NULL,
  snapshot_json TEXT NOT NULL CHECK (json_valid(snapshot_json)),
  PRIMARY KEY (record_id, revision),
  UNIQUE (actor_account_id, idempotency_key),
  CHECK (json_extract(snapshot_json, '$.id') IS record_id),
  CHECK (json_extract(snapshot_json, '$.expected_revision') IS 0),
  CHECK (typeof(json_extract(snapshot_json, '$.target_id')) = 'text' AND length(json_extract(snapshot_json, '$.target_id')) = 36),
  CHECK (typeof(json_extract(snapshot_json, '$.target_revision')) = 'integer' AND json_extract(snapshot_json, '$.target_revision') > 0),
  CHECK (typeof(json_extract(snapshot_json, '$.taken_by')) = 'text' AND length(json_extract(snapshot_json, '$.taken_by')) = 36),
  CHECK (json_extract(snapshot_json, '$.outlook.target.id') IS json_extract(snapshot_json, '$.target_id')),
  CHECK (json_extract(snapshot_json, '$.outlook.target.revision') IS json_extract(snapshot_json, '$.target_revision')),
  CHECK (typeof(json_extract(snapshot_json, '$.outlook.probability.revision')) = 'integer'),
  CHECK (json_type(snapshot_json, '$.outlook.forecast.lines') = 'array'),
  CHECK (json_type(snapshot_json, '$.outlook.actual.orders') = 'array')
);
--> statement-breakpoint
CREATE INDEX target_period ON target_revisions(json_extract(snapshot_json, '$.starts_on'), json_extract(snapshot_json, '$.ends_on'));
--> statement-breakpoint
CREATE UNIQUE INDEX target_probability_period_once ON target_probability_revisions(json_extract(snapshot_json, '$.starts_on'), json_extract(snapshot_json, '$.ends_on')) WHERE revision = 1;
--> statement-breakpoint
CREATE INDEX target_snapshot_target ON target_snapshot_revisions(json_extract(snapshot_json, '$.target_id'));
--> statement-breakpoint
CREATE TRIGGER target_append BEFORE INSERT ON target_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM target_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER target_final BEFORE INSERT ON target_revisions
WHEN EXISTS (
  SELECT 1 FROM target_revisions
  WHERE record_id = NEW.record_id AND json_extract(snapshot_json, '$.status') = 'cancelled'
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:target_cancelled'); END;
--> statement-breakpoint
CREATE TRIGGER target_fixed BEFORE INSERT ON target_revisions
WHEN NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM target_revisions first
  WHERE first.record_id = NEW.record_id AND first.revision = 1
    AND json_extract(first.snapshot_json, '$.created_by') IS json_extract(NEW.snapshot_json, '$.created_by')
    AND json_extract(first.snapshot_json, '$.scope.kind') IS json_extract(NEW.snapshot_json, '$.scope.kind')
    AND json_extract(first.snapshot_json, '$.scope.organization_id') IS json_extract(NEW.snapshot_json, '$.scope.organization_id')
    AND json_extract(first.snapshot_json, '$.scope.employee_id') IS json_extract(NEW.snapshot_json, '$.scope.employee_id')
    AND json_extract(first.snapshot_json, '$.starts_on') IS json_extract(NEW.snapshot_json, '$.starts_on')
    AND json_extract(first.snapshot_json, '$.ends_on') IS json_extract(NEW.snapshot_json, '$.ends_on')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:target_fixed'); END;
--> statement-breakpoint
CREATE TRIGGER target_one_per_scope BEFORE INSERT ON target_revisions
WHEN NEW.revision = 1 AND EXISTS (
  SELECT 1 FROM target_revisions other
  WHERE other.record_id != NEW.record_id
    AND other.revision = (SELECT max(head.revision) FROM target_revisions head WHERE head.record_id = other.record_id)
    AND json_extract(other.snapshot_json, '$.status') = 'active'
    AND json_extract(other.snapshot_json, '$.starts_on') = json_extract(NEW.snapshot_json, '$.starts_on')
    AND json_extract(other.snapshot_json, '$.ends_on') = json_extract(NEW.snapshot_json, '$.ends_on')
    AND json_extract(other.snapshot_json, '$.scope.kind') IS json_extract(NEW.snapshot_json, '$.scope.kind')
    AND json_extract(other.snapshot_json, '$.scope.organization_id') IS json_extract(NEW.snapshot_json, '$.scope.organization_id')
    AND json_extract(other.snapshot_json, '$.scope.employee_id') IS json_extract(NEW.snapshot_json, '$.scope.employee_id')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:target_duplicate'); END;
--> statement-breakpoint
CREATE TRIGGER target_no_update BEFORE UPDATE ON target_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER target_no_delete BEFORE DELETE ON target_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER target_probability_append BEFORE INSERT ON target_probability_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM target_probability_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER target_probability_fixed BEFORE INSERT ON target_probability_revisions
WHEN NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM target_probability_revisions first
  WHERE first.record_id = NEW.record_id AND first.revision = 1
    AND json_extract(first.snapshot_json, '$.starts_on') IS json_extract(NEW.snapshot_json, '$.starts_on')
    AND json_extract(first.snapshot_json, '$.ends_on') IS json_extract(NEW.snapshot_json, '$.ends_on')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:target_probability_fixed'); END;
--> statement-breakpoint
CREATE TRIGGER target_probability_no_update BEFORE UPDATE ON target_probability_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER target_probability_no_delete BEFORE DELETE ON target_probability_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER target_snapshot_current BEFORE INSERT ON target_snapshot_revisions
WHEN NOT EXISTS (
  SELECT 1 FROM target_revisions target
  WHERE target.record_id = json_extract(NEW.snapshot_json, '$.target_id')
    AND target.revision = json_extract(NEW.snapshot_json, '$.target_revision')
    AND target.revision = (SELECT max(head.revision) FROM target_revisions head WHERE head.record_id = target.record_id)
    AND json_extract(target.snapshot_json, '$.status') = 'active'
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:target_unavailable'); END;
--> statement-breakpoint
CREATE TRIGGER target_snapshot_no_update BEFORE UPDATE ON target_snapshot_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER target_snapshot_no_delete BEFORE DELETE ON target_snapshot_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
INSERT OR IGNORE INTO system_iam_role_permissions (role_id, permission_key)
SELECT id, permission_key FROM system_iam_roles
CROSS JOIN (
  SELECT 'target:read' AS permission_key
  UNION ALL SELECT 'target:write'
)
WHERE key = 'company:root';

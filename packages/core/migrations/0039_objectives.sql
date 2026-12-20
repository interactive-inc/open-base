CREATE TABLE objective_revisions (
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
  CHECK (json_extract(snapshot_json, '$.level') IN ('company', 'organization')),
  CHECK (json_extract(snapshot_json, '$.status') IN ('active', 'closed', 'cancelled')),
  CHECK (json_extract(snapshot_json, '$.action') IN ('register', 'amend', 'close', 'cancel')),
  CHECK ((revision = 1) = (json_extract(snapshot_json, '$.action') = 'register')),
  CHECK ((json_extract(snapshot_json, '$.status') = 'closed') = (json_extract(snapshot_json, '$.action') = 'close')),
  CHECK ((json_extract(snapshot_json, '$.status') = 'cancelled') = (json_extract(snapshot_json, '$.action') = 'cancel')),
  CHECK (typeof(json_extract(snapshot_json, '$.organization_id')) = 'text' AND length(json_extract(snapshot_json, '$.organization_id')) = 36),
  CHECK (typeof(json_extract(snapshot_json, '$.owner_id')) = 'text' AND length(json_extract(snapshot_json, '$.owner_id')) = 36),
  CHECK (typeof(json_extract(snapshot_json, '$.created_by')) = 'text' AND length(json_extract(snapshot_json, '$.created_by')) = 36),
  CHECK (json_extract(snapshot_json, '$.starts_on') GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  CHECK (json_extract(snapshot_json, '$.ends_on') GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  CHECK (json_extract(snapshot_json, '$.starts_on') <= json_extract(snapshot_json, '$.ends_on')),
  CHECK (json_type(snapshot_json, '$.visibility.organization') IN ('true', 'false')),
  CHECK (json_type(snapshot_json, '$.visibility.viewer_ids') = 'array'),
  CHECK (json_extract(snapshot_json, '$.parent') IS NULL OR json_extract(snapshot_json, '$.parent.id') IS NOT record_id),
  CHECK (json_extract(snapshot_json, '$.level') = 'organization' OR json_extract(snapshot_json, '$.parent') IS NULL)
);
--> statement-breakpoint
CREATE TABLE objective_indicator_revisions (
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
  CHECK (json_extract(snapshot_json, '$.status') IN ('active', 'retired')),
  CHECK (json_extract(snapshot_json, '$.action') IN ('define', 'revise', 'retire')),
  CHECK ((revision = 1) = (json_extract(snapshot_json, '$.action') = 'define')),
  CHECK ((json_extract(snapshot_json, '$.status') = 'retired') = (json_extract(snapshot_json, '$.action') = 'retire')),
  CHECK (typeof(json_extract(snapshot_json, '$.objective_id')) = 'text' AND length(json_extract(snapshot_json, '$.objective_id')) = 36),
  CHECK (typeof(json_extract(snapshot_json, '$.scale')) = 'integer' AND json_extract(snapshot_json, '$.scale') BETWEEN 0 AND 6),
  CHECK (typeof(json_extract(snapshot_json, '$.target')) = 'text' AND length(json_extract(snapshot_json, '$.target')) BETWEEN 1 AND 24),
  CHECK (
    CASE WHEN instr(json_extract(snapshot_json, '$.target'), '.') = 0 THEN 0
      ELSE length(json_extract(snapshot_json, '$.target')) - instr(json_extract(snapshot_json, '$.target'), '.')
    END = json_extract(snapshot_json, '$.scale')
  )
);
--> statement-breakpoint
CREATE TABLE objective_measurement_revisions (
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
  CHECK (json_extract(snapshot_json, '$.status') IN ('recorded', 'void')),
  CHECK (json_extract(snapshot_json, '$.action') IN ('record', 'correct', 'void')),
  CHECK ((revision = 1) = (json_extract(snapshot_json, '$.action') = 'record')),
  CHECK ((json_extract(snapshot_json, '$.status') = 'void') = (json_extract(snapshot_json, '$.action') = 'void')),
  CHECK (typeof(json_extract(snapshot_json, '$.objective_id')) = 'text' AND length(json_extract(snapshot_json, '$.objective_id')) = 36),
  CHECK (typeof(json_extract(snapshot_json, '$.indicator_id')) = 'text' AND length(json_extract(snapshot_json, '$.indicator_id')) = 36),
  CHECK (typeof(json_extract(snapshot_json, '$.indicator_revision')) = 'integer' AND json_extract(snapshot_json, '$.indicator_revision') > 0),
  CHECK (typeof(json_extract(snapshot_json, '$.recorded_by')) = 'text' AND length(json_extract(snapshot_json, '$.recorded_by')) = 36),
  CHECK (json_extract(snapshot_json, '$.measured_on') GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  CHECK (typeof(json_extract(snapshot_json, '$.value')) = 'text' AND length(json_extract(snapshot_json, '$.value')) BETWEEN 1 AND 24),
  CHECK (typeof(json_extract(snapshot_json, '$.evidence')) = 'text' AND length(json_extract(snapshot_json, '$.evidence')) > 0),
  CHECK (json_extract(snapshot_json, '$.source.kind') IN ('manual', 'import'))
);
--> statement-breakpoint
CREATE INDEX objective_organization ON objective_revisions(json_extract(snapshot_json, '$.organization_id'));
--> statement-breakpoint
CREATE INDEX objective_parent ON objective_revisions(json_extract(snapshot_json, '$.parent.id'));
--> statement-breakpoint
CREATE INDEX objective_indicator_objective ON objective_indicator_revisions(json_extract(snapshot_json, '$.objective_id'));
--> statement-breakpoint
CREATE INDEX objective_measurement_indicator ON objective_measurement_revisions(json_extract(snapshot_json, '$.indicator_id'), revision);
--> statement-breakpoint
CREATE INDEX objective_measurement_objective ON objective_measurement_revisions(json_extract(snapshot_json, '$.objective_id'));
--> statement-breakpoint
CREATE TRIGGER objective_append BEFORE INSERT ON objective_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM objective_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER objective_final BEFORE INSERT ON objective_revisions
WHEN EXISTS (
  SELECT 1 FROM objective_revisions
  WHERE record_id = NEW.record_id AND json_extract(snapshot_json, '$.status') IN ('closed', 'cancelled')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:objective_finalized'); END;
--> statement-breakpoint
CREATE TRIGGER objective_fixed BEFORE INSERT ON objective_revisions
WHEN NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM objective_revisions first
  WHERE first.record_id = NEW.record_id AND first.revision = 1
    AND json_extract(first.snapshot_json, '$.created_by') IS json_extract(NEW.snapshot_json, '$.created_by')
    AND json_extract(first.snapshot_json, '$.level') IS json_extract(NEW.snapshot_json, '$.level')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:objective_fixed'); END;
--> statement-breakpoint
CREATE TRIGGER objective_no_update BEFORE UPDATE ON objective_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER objective_no_delete BEFORE DELETE ON objective_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER objective_indicator_append BEFORE INSERT ON objective_indicator_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM objective_indicator_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER objective_indicator_final BEFORE INSERT ON objective_indicator_revisions
WHEN EXISTS (
  SELECT 1 FROM objective_indicator_revisions
  WHERE record_id = NEW.record_id AND json_extract(snapshot_json, '$.status') = 'retired'
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:objective_indicator_retired'); END;
--> statement-breakpoint
CREATE TRIGGER objective_indicator_fixed BEFORE INSERT ON objective_indicator_revisions
WHEN NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM objective_indicator_revisions first
  WHERE first.record_id = NEW.record_id AND first.revision = 1
    AND json_extract(first.snapshot_json, '$.objective_id') IS json_extract(NEW.snapshot_json, '$.objective_id')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:objective_indicator_fixed'); END;
--> statement-breakpoint
CREATE TRIGGER objective_indicator_objective_active BEFORE INSERT ON objective_indicator_revisions
WHEN NOT EXISTS (
  SELECT 1 FROM objective_revisions objective
  WHERE objective.record_id = json_extract(NEW.snapshot_json, '$.objective_id')
    AND objective.revision = (
      SELECT max(revision) FROM objective_revisions latest WHERE latest.record_id = objective.record_id
    )
    AND json_extract(objective.snapshot_json, '$.status') = 'active'
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:objective_unavailable'); END;
--> statement-breakpoint
CREATE TRIGGER objective_indicator_no_update BEFORE UPDATE ON objective_indicator_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER objective_indicator_no_delete BEFORE DELETE ON objective_indicator_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER objective_measurement_append BEFORE INSERT ON objective_measurement_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM objective_measurement_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER objective_measurement_final BEFORE INSERT ON objective_measurement_revisions
WHEN EXISTS (
  SELECT 1 FROM objective_measurement_revisions
  WHERE record_id = NEW.record_id AND json_extract(snapshot_json, '$.status') = 'void'
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:objective_measurement_void'); END;
--> statement-breakpoint
CREATE TRIGGER objective_measurement_fixed BEFORE INSERT ON objective_measurement_revisions
WHEN NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM objective_measurement_revisions first
  WHERE first.record_id = NEW.record_id AND first.revision = 1
    AND json_extract(first.snapshot_json, '$.objective_id') IS json_extract(NEW.snapshot_json, '$.objective_id')
    AND json_extract(first.snapshot_json, '$.indicator_id') IS json_extract(NEW.snapshot_json, '$.indicator_id')
    AND json_extract(first.snapshot_json, '$.indicator_revision') IS json_extract(NEW.snapshot_json, '$.indicator_revision')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:objective_measurement_fixed'); END;
--> statement-breakpoint
CREATE TRIGGER objective_measurement_definition BEFORE INSERT ON objective_measurement_revisions
WHEN NOT EXISTS (
  SELECT 1 FROM objective_indicator_revisions indicator
  WHERE indicator.record_id = json_extract(NEW.snapshot_json, '$.indicator_id')
    AND indicator.revision = json_extract(NEW.snapshot_json, '$.indicator_revision')
    AND json_extract(indicator.snapshot_json, '$.objective_id') IS json_extract(NEW.snapshot_json, '$.objective_id')
    AND json_extract(indicator.snapshot_json, '$.status') = 'active'
    AND (
      CASE WHEN instr(json_extract(NEW.snapshot_json, '$.value'), '.') = 0 THEN 0
        ELSE length(json_extract(NEW.snapshot_json, '$.value')) - instr(json_extract(NEW.snapshot_json, '$.value'), '.')
      END
    ) = json_extract(indicator.snapshot_json, '$.scale')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:objective_indicator_mismatch'); END;
--> statement-breakpoint
CREATE TRIGGER objective_measurement_current_definition BEFORE INSERT ON objective_measurement_revisions
WHEN NEW.revision = 1 AND json_extract(NEW.snapshot_json, '$.indicator_revision') IS NOT (
  SELECT max(revision) FROM objective_indicator_revisions
  WHERE record_id = json_extract(NEW.snapshot_json, '$.indicator_id')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:objective_indicator_revised'); END;
--> statement-breakpoint
CREATE TRIGGER objective_measurement_objective_active BEFORE INSERT ON objective_measurement_revisions
WHEN NOT EXISTS (
  SELECT 1 FROM objective_revisions objective
  WHERE objective.record_id = json_extract(NEW.snapshot_json, '$.objective_id')
    AND objective.revision = (
      SELECT max(revision) FROM objective_revisions latest WHERE latest.record_id = objective.record_id
    )
    AND json_extract(objective.snapshot_json, '$.status') = 'active'
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:objective_unavailable'); END;
--> statement-breakpoint
CREATE TRIGGER objective_measurement_no_update BEFORE UPDATE ON objective_measurement_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER objective_measurement_no_delete BEFORE DELETE ON objective_measurement_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
INSERT OR IGNORE INTO system_iam_role_permissions (role_id, permission_key)
SELECT id, permission_key FROM system_iam_roles
CROSS JOIN (
  SELECT 'objective:read' AS permission_key
  UNION ALL SELECT 'objective:write'
  UNION ALL SELECT 'objective:record'
)
WHERE key = 'company:root';

CREATE TABLE budget_revisions (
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
  CHECK (json_extract(snapshot_json, '$.change.type') IN ('drafted', 'confirmed', 'cancelled')),
  CHECK (
    json_extract(snapshot_json, '$.status') IS CASE json_extract(snapshot_json, '$.change.type')
      WHEN 'drafted' THEN 'draft' WHEN 'confirmed' THEN 'confirmed' ELSE 'cancelled' END
  ),
  CHECK (revision > 1 OR json_extract(snapshot_json, '$.change.type') = 'drafted'),
  CHECK (json_extract(snapshot_json, '$.scope.kind') IN ('company', 'organization')),
  CHECK (
    (json_extract(snapshot_json, '$.scope.kind') = 'organization') =
    (typeof(json_extract(snapshot_json, '$.scope.organization_id')) = 'text' AND length(json_extract(snapshot_json, '$.scope.organization_id')) = 36)
  ),
  CHECK (json_extract(snapshot_json, '$.fiscal_year.starts_month') GLOB '[12][0-9][0-9][0-9]-[01][0-9]'),
  CHECK (json_extract(snapshot_json, '$.fiscal_year.ends_month') GLOB '[12][0-9][0-9][0-9]-[01][0-9]'),
  CHECK (
    (CAST(substr(json_extract(snapshot_json, '$.fiscal_year.ends_month'), 1, 4) AS INTEGER)
      - CAST(substr(json_extract(snapshot_json, '$.fiscal_year.starts_month'), 1, 4) AS INTEGER)) * 12
    + CAST(substr(json_extract(snapshot_json, '$.fiscal_year.ends_month'), 6, 2) AS INTEGER)
    - CAST(substr(json_extract(snapshot_json, '$.fiscal_year.starts_month'), 6, 2) AS INTEGER) + 1
    BETWEEN 1 AND 12
  ),
  CHECK (json_type(snapshot_json, '$.lines') = 'array'),
  CHECK (typeof(json_extract(snapshot_json, '$.drafted_by')) = 'text' AND length(json_extract(snapshot_json, '$.drafted_by')) = 36),
  CHECK (typeof(json_extract(snapshot_json, '$.total_yen')) = 'integer' AND json_extract(snapshot_json, '$.total_yen') >= 0),
  CHECK (json_type(snapshot_json, '$.confirmation') IN ('null', 'object')),
  CHECK (
    json_extract(snapshot_json, '$.change.type') != 'confirmed' OR (
      json_extract(snapshot_json, '$.confirmation.revision') IS revision
      AND json_extract(snapshot_json, '$.confirmation.application_number') IS json_extract(snapshot_json, '$.change.application_number')
    )
  ),
  CHECK (
    json_type(snapshot_json, '$.confirmation') = 'null' OR (
      json_extract(snapshot_json, '$.scope.kind') = 'company'
        AND json_type(snapshot_json, '$.confirmation.organization_unit') = 'null'
    ) OR (
      json_extract(snapshot_json, '$.scope.kind') = 'organization'
        AND json_extract(snapshot_json, '$.confirmation.organization_unit.id') IS json_extract(snapshot_json, '$.scope.organization_id')
    )
  )
);
--> statement-breakpoint
CREATE INDEX budget_fiscal_year ON budget_revisions(json_extract(snapshot_json, '$.fiscal_year.starts_month'), json_extract(snapshot_json, '$.fiscal_year.ends_month'));
--> statement-breakpoint
CREATE TRIGGER budget_append BEFORE INSERT ON budget_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM budget_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER budget_final BEFORE INSERT ON budget_revisions
WHEN EXISTS (
  SELECT 1 FROM budget_revisions
  WHERE record_id = NEW.record_id AND json_extract(snapshot_json, '$.status') = 'cancelled'
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:budget_cancelled'); END;
--> statement-breakpoint
CREATE TRIGGER budget_fixed BEFORE INSERT ON budget_revisions
WHEN NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM budget_revisions first
  WHERE first.record_id = NEW.record_id AND first.revision = 1
    AND json_extract(first.snapshot_json, '$.scope.kind') IS json_extract(NEW.snapshot_json, '$.scope.kind')
    AND json_extract(first.snapshot_json, '$.scope.organization_id') IS json_extract(NEW.snapshot_json, '$.scope.organization_id')
    AND json_extract(first.snapshot_json, '$.fiscal_year.starts_month') IS json_extract(NEW.snapshot_json, '$.fiscal_year.starts_month')
    AND json_extract(first.snapshot_json, '$.fiscal_year.ends_month') IS json_extract(NEW.snapshot_json, '$.fiscal_year.ends_month')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:budget_fixed'); END;
--> statement-breakpoint
CREATE TRIGGER budget_lines BEFORE INSERT ON budget_revisions
WHEN EXISTS (
  SELECT 1 FROM json_each(NEW.snapshot_json, '$.lines') line
  WHERE typeof(json_extract(line.value, '$.account_id')) != 'text'
    OR length(json_extract(line.value, '$.account_id')) != 36
    OR typeof(json_extract(line.value, '$.amount_yen')) != 'integer'
    OR json_extract(line.value, '$.amount_yen') < 0
    OR json_extract(line.value, '$.month') NOT GLOB '[12][0-9][0-9][0-9]-[01][0-9]'
    OR json_extract(line.value, '$.month') < json_extract(NEW.snapshot_json, '$.fiscal_year.starts_month')
    OR json_extract(line.value, '$.month') > json_extract(NEW.snapshot_json, '$.fiscal_year.ends_month')
) OR (
  SELECT count(*) FROM json_each(NEW.snapshot_json, '$.lines')
) != (
  SELECT count(DISTINCT json_extract(value, '$.account_id') || ':' || json_extract(value, '$.month'))
  FROM json_each(NEW.snapshot_json, '$.lines')
) OR (
  SELECT coalesce(sum(json_extract(value, '$.amount_yen')), 0) FROM json_each(NEW.snapshot_json, '$.lines')
) IS NOT json_extract(NEW.snapshot_json, '$.total_yen')
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:budget_lines'); END;
--> statement-breakpoint
CREATE TRIGGER budget_from_draft BEFORE INSERT ON budget_revisions
WHEN json_extract(NEW.snapshot_json, '$.change.type') IN ('confirmed', 'cancelled') AND NOT EXISTS (
  SELECT 1 FROM budget_revisions previous
  WHERE previous.record_id = NEW.record_id AND previous.revision = NEW.revision - 1
    AND json_extract(previous.snapshot_json, '$.status') = 'draft'
    AND json_extract(previous.snapshot_json, '$.title') IS json_extract(NEW.snapshot_json, '$.title')
    AND json_extract(previous.snapshot_json, '$.lines') IS json_extract(NEW.snapshot_json, '$.lines')
    AND json_extract(previous.snapshot_json, '$.drafted_by') IS json_extract(NEW.snapshot_json, '$.drafted_by')
    AND (
      json_extract(NEW.snapshot_json, '$.change.type') = 'confirmed'
      OR (
        json_type(previous.snapshot_json, '$.confirmation') = 'null'
        AND json_type(NEW.snapshot_json, '$.confirmation') = 'null'
      )
    )
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:budget_not_draft'); END;
--> statement-breakpoint
CREATE TRIGGER budget_confirmation_kept BEFORE INSERT ON budget_revisions
WHEN json_extract(NEW.snapshot_json, '$.change.type') = 'drafted' AND NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM budget_revisions previous
  WHERE previous.record_id = NEW.record_id AND previous.revision = NEW.revision - 1
    AND json_extract(previous.snapshot_json, '$.confirmation') IS json_extract(NEW.snapshot_json, '$.confirmation')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:budget_confirmation_changed'); END;
--> statement-breakpoint
CREATE TRIGGER budget_one_per_scope BEFORE INSERT ON budget_revisions
WHEN NEW.revision = 1 AND EXISTS (
  SELECT 1 FROM budget_revisions other
  WHERE other.record_id != NEW.record_id
    AND other.revision = (SELECT max(head.revision) FROM budget_revisions head WHERE head.record_id = other.record_id)
    AND json_extract(other.snapshot_json, '$.status') != 'cancelled'
    AND json_extract(other.snapshot_json, '$.scope.kind') IS json_extract(NEW.snapshot_json, '$.scope.kind')
    AND json_extract(other.snapshot_json, '$.scope.organization_id') IS json_extract(NEW.snapshot_json, '$.scope.organization_id')
    AND json_extract(other.snapshot_json, '$.fiscal_year.starts_month') <= json_extract(NEW.snapshot_json, '$.fiscal_year.ends_month')
    AND json_extract(other.snapshot_json, '$.fiscal_year.ends_month') >= json_extract(NEW.snapshot_json, '$.fiscal_year.starts_month')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:budget_period_taken'); END;
--> statement-breakpoint
CREATE TRIGGER budget_no_update BEFORE UPDATE ON budget_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER budget_no_delete BEFORE DELETE ON budget_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
INSERT OR IGNORE INTO system_iam_role_permissions (role_id, permission_key)
SELECT id, permission_key FROM system_iam_roles
CROSS JOIN (
  SELECT 'budget:read' AS permission_key
  UNION ALL SELECT 'budget:write'
)
WHERE key = 'company:root';

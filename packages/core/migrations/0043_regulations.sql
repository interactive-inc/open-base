CREATE TABLE regulation_revisions (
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
  CHECK (json_extract(snapshot_json, '$.change.type') IN ('drafted', 'established', 'cancelled')),
  CHECK (
    json_extract(snapshot_json, '$.status') IS CASE json_extract(snapshot_json, '$.change.type')
      WHEN 'drafted' THEN 'draft' WHEN 'established' THEN 'established' ELSE 'cancelled' END
  ),
  CHECK (revision > 1 OR json_extract(snapshot_json, '$.change.type') = 'drafted'),
  CHECK (json_extract(snapshot_json, '$.kind') IN ('work_rules', 'rule', 'overtime_agreement', 'agreement')),
  CHECK (typeof(json_extract(snapshot_json, '$.title')) = 'text' AND length(json_extract(snapshot_json, '$.title')) BETWEEN 1 AND 200),
  CHECK (typeof(json_extract(snapshot_json, '$.body')) = 'text' AND length(json_extract(snapshot_json, '$.body')) BETWEEN 1 AND 100000),
  CHECK (json_extract(snapshot_json, '$.effective_from') GLOB '[12][0-9][0-9][0-9]-[01][0-9]-[0-3][0-9]'),
  CHECK (
    json_type(snapshot_json, '$.effective_until') = 'null' OR (
      json_extract(snapshot_json, '$.effective_until') GLOB '[12][0-9][0-9][0-9]-[01][0-9]-[0-3][0-9]'
      AND json_extract(snapshot_json, '$.effective_until') >= json_extract(snapshot_json, '$.effective_from')
    )
  ),
  CHECK (json_extract(snapshot_json, '$.kind') != 'overtime_agreement' OR json_type(snapshot_json, '$.effective_until') = 'text'),
  CHECK (json_type(snapshot_json, '$.limits') = 'array' AND json_array_length(snapshot_json, '$.limits') <= 50),
  CHECK (
    json_extract(snapshot_json, '$.kind') IN ('overtime_agreement', 'agreement')
    OR json_array_length(snapshot_json, '$.limits') = 0
  ),
  CHECK (json_type(snapshot_json, '$.documents') = 'array' AND json_array_length(snapshot_json, '$.documents') <= 20),
  CHECK (
    json_type(snapshot_json, '$.renewal') = 'null' OR (
      json_extract(snapshot_json, '$.kind') IN ('overtime_agreement', 'agreement')
      AND json_type(snapshot_json, '$.effective_until') = 'text'
      AND typeof(json_extract(snapshot_json, '$.renewal.owner_employee_id')) = 'text'
      AND length(json_extract(snapshot_json, '$.renewal.owner_employee_id')) = 36
      AND typeof(json_extract(snapshot_json, '$.renewal.notice_days')) = 'integer'
      AND json_extract(snapshot_json, '$.renewal.notice_days') BETWEEN 0 AND 365
    )
  ),
  CHECK (typeof(json_extract(snapshot_json, '$.drafted_by')) = 'text' AND length(json_extract(snapshot_json, '$.drafted_by')) = 36),
  CHECK (
    (json_extract(snapshot_json, '$.change.type') = 'established')
    = (typeof(json_extract(snapshot_json, '$.version')) = 'integer')
  ),
  CHECK (json_type(snapshot_json, '$.established') IN ('null', 'object')),
  CHECK (
    json_extract(snapshot_json, '$.change.type') != 'established' OR (
      json_extract(snapshot_json, '$.established.revision') IS revision
      AND json_extract(snapshot_json, '$.established.version') IS json_extract(snapshot_json, '$.version')
      AND json_extract(snapshot_json, '$.established.application_number') IS json_extract(snapshot_json, '$.change.application_number')
      AND json_extract(snapshot_json, '$.established.effective_from') IS json_extract(snapshot_json, '$.effective_from')
      AND json_extract(snapshot_json, '$.established.effective_until') IS json_extract(snapshot_json, '$.effective_until')
    )
  ),
  CHECK (
    json_extract(snapshot_json, '$.change.type') != 'drafted'
    OR (json_type(snapshot_json, '$.established') = 'null') = (json_type(snapshot_json, '$.amendment_summary') = 'null')
  )
);
--> statement-breakpoint
CREATE INDEX regulation_status ON regulation_revisions(json_extract(snapshot_json, '$.status'));
--> statement-breakpoint
CREATE TRIGGER regulation_append BEFORE INSERT ON regulation_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM regulation_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER regulation_final BEFORE INSERT ON regulation_revisions
WHEN EXISTS (
  SELECT 1 FROM regulation_revisions
  WHERE record_id = NEW.record_id AND json_extract(snapshot_json, '$.status') = 'cancelled'
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:regulation_cancelled'); END;
--> statement-breakpoint
CREATE TRIGGER regulation_kind_fixed BEFORE INSERT ON regulation_revisions
WHEN NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM regulation_revisions first
  WHERE first.record_id = NEW.record_id AND first.revision = 1
    AND json_extract(first.snapshot_json, '$.kind') IS json_extract(NEW.snapshot_json, '$.kind')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:regulation_kind_fixed'); END;
--> statement-breakpoint
CREATE TRIGGER regulation_limits BEFORE INSERT ON regulation_revisions
WHEN EXISTS (
  SELECT 1 FROM json_each(NEW.snapshot_json, '$.limits') item
  WHERE typeof(json_extract(item.value, '$.key')) != 'text'
    OR json_extract(item.value, '$.key') NOT GLOB '[a-z]*'
    OR typeof(json_extract(item.value, '$.value')) != 'integer'
    OR json_extract(item.value, '$.value') NOT BETWEEN 0 AND 1000000
    OR json_extract(item.value, '$.unit') NOT IN ('minutes', 'hours', 'days', 'times')
) OR (
  SELECT count(*) FROM json_each(NEW.snapshot_json, '$.limits')
) != (
  SELECT count(DISTINCT json_extract(value, '$.key')) FROM json_each(NEW.snapshot_json, '$.limits')
) OR EXISTS (
  SELECT 1 FROM json_each(NEW.snapshot_json, '$.documents') item
  WHERE typeof(json_extract(item.value, '$.attachment_id')) != 'text'
    OR length(json_extract(item.value, '$.sha256')) != 64
) OR (
  SELECT count(*) FROM json_each(NEW.snapshot_json, '$.documents')
) != (
  SELECT count(DISTINCT json_extract(value, '$.attachment_id')) FROM json_each(NEW.snapshot_json, '$.documents')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:regulation_contents'); END;
--> statement-breakpoint
CREATE TRIGGER regulation_from_draft BEFORE INSERT ON regulation_revisions
WHEN json_extract(NEW.snapshot_json, '$.change.type') IN ('established', 'cancelled') AND NOT EXISTS (
  SELECT 1 FROM regulation_revisions previous
  WHERE previous.record_id = NEW.record_id AND previous.revision = NEW.revision - 1
    AND json_extract(previous.snapshot_json, '$.status') = 'draft'
    AND json_extract(previous.snapshot_json, '$.title') IS json_extract(NEW.snapshot_json, '$.title')
    AND json_extract(previous.snapshot_json, '$.body') IS json_extract(NEW.snapshot_json, '$.body')
    AND json_extract(previous.snapshot_json, '$.effective_from') IS json_extract(NEW.snapshot_json, '$.effective_from')
    AND json_extract(previous.snapshot_json, '$.effective_until') IS json_extract(NEW.snapshot_json, '$.effective_until')
    AND json_extract(previous.snapshot_json, '$.limits') IS json_extract(NEW.snapshot_json, '$.limits')
    AND json_extract(previous.snapshot_json, '$.documents') IS json_extract(NEW.snapshot_json, '$.documents')
    AND json_extract(previous.snapshot_json, '$.renewal') IS json_extract(NEW.snapshot_json, '$.renewal')
    AND json_extract(previous.snapshot_json, '$.amendment_summary') IS json_extract(NEW.snapshot_json, '$.amendment_summary')
    AND json_extract(previous.snapshot_json, '$.drafted_by') IS json_extract(NEW.snapshot_json, '$.drafted_by')
    AND (
      (
        json_extract(NEW.snapshot_json, '$.change.type') = 'established'
        AND json_extract(NEW.snapshot_json, '$.established.version')
          IS coalesce(json_extract(previous.snapshot_json, '$.established.version'), 0) + 1
      ) OR (
        json_extract(NEW.snapshot_json, '$.change.type') = 'cancelled'
        AND json_type(previous.snapshot_json, '$.established') = 'null'
        AND json_type(NEW.snapshot_json, '$.established') = 'null'
      )
    )
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:regulation_not_draft'); END;
--> statement-breakpoint
CREATE TRIGGER regulation_established_kept BEFORE INSERT ON regulation_revisions
WHEN json_extract(NEW.snapshot_json, '$.change.type') = 'drafted' AND NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM regulation_revisions previous
  WHERE previous.record_id = NEW.record_id AND previous.revision = NEW.revision - 1
    AND json_extract(previous.snapshot_json, '$.established') IS json_extract(NEW.snapshot_json, '$.established')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:regulation_established_changed'); END;
--> statement-breakpoint
CREATE TRIGGER regulation_effective_order BEFORE INSERT ON regulation_revisions
WHEN NEW.revision > 1 AND EXISTS (
  SELECT 1 FROM regulation_revisions previous
  WHERE previous.record_id = NEW.record_id AND previous.revision = NEW.revision - 1
    AND json_type(previous.snapshot_json, '$.established') = 'object'
    AND json_extract(NEW.snapshot_json, '$.effective_from') <= json_extract(previous.snapshot_json, '$.established.effective_from')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:regulation_effective_order'); END;
--> statement-breakpoint
CREATE TRIGGER regulation_revision_no_update BEFORE UPDATE ON regulation_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER regulation_revision_no_delete BEFORE DELETE ON regulation_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TABLE regulation_events (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
  regulation_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('notified', 'filed', 'consulted', 'reminded', 'retracted')),
  occurred_on TEXT NOT NULL CHECK (occurred_on GLOB '[12][0-9][0-9][0-9]-[01][0-9]-[0-3][0-9]'),
  method TEXT CHECK (method IS NULL OR method IN ('posting', 'delivery', 'electronic')),
  note TEXT CHECK (note IS NULL OR length(note) BETWEEN 1 AND 1000),
  employee_id TEXT CHECK (employee_id IS NULL OR length(employee_id) = 36),
  retracts_id TEXT REFERENCES regulation_events(id) ON DELETE RESTRICT,
  actor_account_id TEXT NOT NULL REFERENCES system_accounts(id) ON DELETE RESTRICT,
  request_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) = 36),
  recorded_at TEXT NOT NULL,
  UNIQUE (actor_account_id, idempotency_key),
  UNIQUE (retracts_id),
  FOREIGN KEY (regulation_id, revision) REFERENCES regulation_revisions(record_id, revision),
  CHECK ((kind = 'notified') = (method IS NOT NULL)),
  CHECK ((kind = 'reminded') = (employee_id IS NOT NULL)),
  CHECK ((kind = 'retracted') = (retracts_id IS NOT NULL)),
  CHECK (kind != 'retracted' OR note IS NOT NULL)
);
--> statement-breakpoint
CREATE INDEX regulation_event_regulation ON regulation_events(regulation_id, revision);
--> statement-breakpoint
CREATE TRIGGER regulation_event_established BEFORE INSERT ON regulation_events
WHEN NEW.kind IN ('notified', 'filed', 'reminded') AND NOT EXISTS (
  SELECT 1 FROM regulation_revisions version
  WHERE version.record_id = NEW.regulation_id AND version.revision = NEW.revision
    AND json_extract(version.snapshot_json, '$.status') = 'established'
)
BEGIN SELECT raise(ABORT, 'regulation_event_rejected:not_established'); END;
--> statement-breakpoint
CREATE TRIGGER regulation_event_reminded BEFORE INSERT ON regulation_events
WHEN NEW.kind = 'reminded' AND NOT EXISTS (
  SELECT 1 FROM regulation_revisions version
  WHERE version.record_id = NEW.regulation_id AND version.revision = NEW.revision
    AND json_extract(version.snapshot_json, '$.kind') IN ('overtime_agreement', 'agreement')
    AND json_extract(version.snapshot_json, '$.renewal.owner_employee_id') IS NEW.employee_id
)
BEGIN SELECT raise(ABORT, 'regulation_event_rejected:renewal'); END;
--> statement-breakpoint
CREATE TRIGGER regulation_event_retracts BEFORE INSERT ON regulation_events
WHEN NEW.kind = 'retracted' AND NOT EXISTS (
  SELECT 1 FROM regulation_events target
  WHERE target.id = NEW.retracts_id AND target.regulation_id = NEW.regulation_id
    AND target.revision = NEW.revision
    AND target.kind IN ('notified', 'filed', 'consulted')
)
BEGIN SELECT raise(ABORT, 'regulation_event_rejected:retracts'); END;
--> statement-breakpoint
CREATE TRIGGER regulation_event_no_update BEFORE UPDATE ON regulation_events
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER regulation_event_no_delete BEFORE DELETE ON regulation_events
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TABLE regulation_acknowledgments (
  regulation_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  employee_id TEXT NOT NULL CHECK (length(employee_id) = 36),
  actor_account_id TEXT NOT NULL REFERENCES system_accounts(id) ON DELETE RESTRICT,
  request_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) = 36),
  acknowledged_at TEXT NOT NULL,
  PRIMARY KEY (regulation_id, revision, employee_id),
  UNIQUE (actor_account_id, idempotency_key),
  FOREIGN KEY (regulation_id, revision) REFERENCES regulation_revisions(record_id, revision)
);
--> statement-breakpoint
CREATE TRIGGER regulation_acknowledgment_noticed BEFORE INSERT ON regulation_acknowledgments
WHEN NOT EXISTS (
  SELECT 1 FROM regulation_revisions version
  WHERE version.record_id = NEW.regulation_id AND version.revision = NEW.revision
    AND json_extract(version.snapshot_json, '$.status') = 'established'
    AND EXISTS (
      SELECT 1 FROM regulation_events notice
      WHERE notice.regulation_id = NEW.regulation_id AND notice.revision = NEW.revision
        AND notice.kind = 'notified'
        AND NOT EXISTS (SELECT 1 FROM regulation_events retraction WHERE retraction.retracts_id = notice.id)
    )
)
BEGIN SELECT raise(ABORT, 'regulation_acknowledgment_rejected'); END;
--> statement-breakpoint
CREATE TRIGGER regulation_acknowledgment_no_update BEFORE UPDATE ON regulation_acknowledgments
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER regulation_acknowledgment_no_delete BEFORE DELETE ON regulation_acknowledgments
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
INSERT OR IGNORE INTO system_iam_role_permissions (role_id, permission_key)
SELECT id, permission_key FROM system_iam_roles
CROSS JOIN (
  SELECT 'regulation:acknowledge' AS permission_key
  UNION ALL SELECT 'regulation:read'
  UNION ALL SELECT 'regulation:write'
)
WHERE key = 'company:root';

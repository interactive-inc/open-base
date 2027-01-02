-- 問い合わせ、事故と通報の従業員の参照を会社台帳の識別子に合わせる。
-- 既存の版を写した後、追記と封筒の更新の条件、索引を元に戻す。
PRAGMA defer_foreign_keys = ON;
--> statement-breakpoint
CREATE TABLE _stage_incident_revisions AS SELECT * FROM incident_revisions;
--> statement-breakpoint
DROP TABLE incident_revisions;
--> statement-breakpoint
CREATE TABLE incident_revisions (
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
  CHECK (typeof(json_extract(snapshot_json, '$.title')) = 'text' AND length(json_extract(snapshot_json, '$.title')) BETWEEN 1 AND 200),
  CHECK (typeof(json_extract(snapshot_json, '$.summary')) = 'text' AND length(json_extract(snapshot_json, '$.summary')) BETWEEN 1 AND 3000),
  CHECK (json_extract(snapshot_json, '$.kind') IN ('leak', 'loss', 'damage', 'unauthorized_access', 'mis_sending', 'other')),
  CHECK (json_extract(snapshot_json, '$.status') IN ('open', 'closed')),
  CHECK (typeof(json_extract(snapshot_json, '$.discovered_at')) = 'text'),
  CHECK (json_extract(snapshot_json, '$.discoverer.type') IN ('principal', 'text')),
  CHECK (json_type(snapshot_json, '$.assignee_employee_id') = 'null' OR (json_type(snapshot_json, '$.assignee_employee_id') = 'text' AND length(json_extract(snapshot_json, '$.assignee_employee_id')) BETWEEN 1 AND 128 AND json_extract(snapshot_json, '$.assignee_employee_id') NOT GLOB ('*[' || char(9,45,13,32,160,5760,8192,45,8202,8232,8233,8239,8287,12288,65279) || ']*'))),
  CHECK (json_type(snapshot_json, '$.affected_records') = 'array' AND json_array_length(snapshot_json, '$.affected_records') <= 200),
  CHECK (json_type(snapshot_json, '$.affected_people') = 'null' OR (
    json_type(snapshot_json, '$.affected_people.estimate') = 'integer'
    AND json_extract(snapshot_json, '$.affected_people.estimate') >= 0
    AND json_type(snapshot_json, '$.affected_people.basis') = 'text'
  )),
  CHECK (
    json_type(snapshot_json, '$.categories.special_care') IN ('true', 'false')
    AND json_type(snapshot_json, '$.categories.financial_damage') IN ('true', 'false')
    AND json_type(snapshot_json, '$.categories.unlawful_purpose') IN ('true', 'false')
    AND json_type(snapshot_json, '$.categories.over_thousand') IN ('true', 'false')
  ),
  CHECK (typeof(json_extract(snapshot_json, '$.reason')) = 'text' AND length(json_extract(snapshot_json, '$.reason')) BETWEEN 1 AND 3000)
);
--> statement-breakpoint
INSERT INTO incident_revisions SELECT * FROM _stage_incident_revisions;
--> statement-breakpoint
DROP TABLE _stage_incident_revisions;
--> statement-breakpoint
CREATE TRIGGER incident_revision_append BEFORE INSERT ON incident_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM incident_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER incident_revision_no_update BEFORE UPDATE ON incident_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER incident_revision_no_delete BEFORE DELETE ON incident_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER incident_first_open BEFORE INSERT ON incident_revisions
WHEN NEW.revision = 1 AND json_extract(NEW.snapshot_json, '$.status') IS NOT 'open'
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:incident_status_invalid'); END;
--> statement-breakpoint
CREATE TRIGGER incident_discovery_fixed BEFORE INSERT ON incident_revisions
WHEN NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM incident_revisions first
  WHERE first.record_id = NEW.record_id AND first.revision = 1
    AND json_extract(first.snapshot_json, '$.discovered_at') IS json_extract(NEW.snapshot_json, '$.discovered_at')
    AND json_extract(first.snapshot_json, '$.discoverer') IS json_extract(NEW.snapshot_json, '$.discoverer')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:incident_content_fixed'); END;
--> statement-breakpoint
CREATE TABLE _stage_whistleblowing_designation_revisions AS SELECT * FROM whistleblowing_designation_revisions;
--> statement-breakpoint
DROP TABLE whistleblowing_designation_revisions;
--> statement-breakpoint
CREATE TABLE whistleblowing_designation_revisions (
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
  CHECK (typeof(json_extract(snapshot_json, '$.employee_id')) = 'text' AND length(json_extract(snapshot_json, '$.employee_id')) BETWEEN 1 AND 128 AND json_extract(snapshot_json, '$.employee_id') NOT GLOB ('*[' || char(9,45,13,32,160,5760,8192,45,8202,8232,8233,8239,8287,12288,65279) || ']*')),
  CHECK (json_type(snapshot_json, '$.kinds') = 'array' AND json_array_length(snapshot_json, '$.kinds') BETWEEN 1 AND 6),
  CHECK (json_extract(snapshot_json, '$.status') IN ('proposed', 'withdrawn', 'designated', 'release_proposed', 'released')),
  CHECK (json_type(snapshot_json, '$.acknowledged_on') = 'null'
    OR date(json_extract(snapshot_json, '$.acknowledged_on')) IS json_extract(snapshot_json, '$.acknowledged_on')),
  CHECK (json_extract(snapshot_json, '$.change.type') IN (
    'proposed', 'withdrawn', 'designated', 'acknowledged', 'release_proposed', 'release_withdrawn', 'released'
  )),
  CHECK ((json_extract(snapshot_json, '$.change.type') IN ('designated', 'released'))
    = (json_type(snapshot_json, '$.change.application_number') = 'integer')),
  CHECK (typeof(json_extract(snapshot_json, '$.reason')) = 'text' AND length(json_extract(snapshot_json, '$.reason')) BETWEEN 1 AND 1000)
);
--> statement-breakpoint
INSERT INTO whistleblowing_designation_revisions SELECT * FROM _stage_whistleblowing_designation_revisions;
--> statement-breakpoint
DROP TABLE _stage_whistleblowing_designation_revisions;
--> statement-breakpoint
CREATE INDEX whistleblowing_designation_employee
ON whistleblowing_designation_revisions(json_extract(snapshot_json, '$.employee_id'));
--> statement-breakpoint
CREATE TRIGGER whistleblowing_designation_revision_append BEFORE INSERT ON whistleblowing_designation_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM whistleblowing_designation_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER whistleblowing_designation_no_update BEFORE UPDATE ON whistleblowing_designation_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER whistleblowing_designation_no_delete BEFORE DELETE ON whistleblowing_designation_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER whistleblowing_designation_first BEFORE INSERT ON whistleblowing_designation_revisions
WHEN NEW.revision = 1 AND (
  json_extract(NEW.snapshot_json, '$.change.type') IS NOT 'proposed'
  OR json_extract(NEW.snapshot_json, '$.status') IS NOT 'proposed'
  OR json_type(NEW.snapshot_json, '$.acknowledged_on') IS NOT 'null'
  OR EXISTS (
    SELECT 1 FROM whistleblowing_designation_revisions other
    WHERE json_extract(other.snapshot_json, '$.employee_id') = json_extract(NEW.snapshot_json, '$.employee_id')
      AND other.revision = (SELECT max(revision) FROM whistleblowing_designation_revisions latest WHERE latest.record_id = other.record_id)
      AND json_extract(other.snapshot_json, '$.status') NOT IN ('withdrawn', 'released')
  )
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:whistleblowing_designation_open'); END;
--> statement-breakpoint
CREATE TRIGGER whistleblowing_designation_fixed BEFORE INSERT ON whistleblowing_designation_revisions
WHEN NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM whistleblowing_designation_revisions previous
  WHERE previous.record_id = NEW.record_id AND previous.revision = NEW.revision - 1
    AND json_extract(previous.snapshot_json, '$.employee_id') IS json_extract(NEW.snapshot_json, '$.employee_id')
    AND json_extract(previous.snapshot_json, '$.kinds') IS json_extract(NEW.snapshot_json, '$.kinds')
    AND (json_type(previous.snapshot_json, '$.acknowledged_on') = 'null'
      OR json_extract(previous.snapshot_json, '$.acknowledged_on') IS json_extract(NEW.snapshot_json, '$.acknowledged_on'))
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:whistleblowing_designation_content_fixed'); END;
--> statement-breakpoint
CREATE TRIGGER whistleblowing_designation_transition BEFORE INSERT ON whistleblowing_designation_revisions
WHEN NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM whistleblowing_designation_revisions previous
  WHERE previous.record_id = NEW.record_id AND previous.revision = NEW.revision - 1
    AND (
      (json_extract(NEW.snapshot_json, '$.change.type') = 'withdrawn'
        AND json_extract(previous.snapshot_json, '$.status') = 'proposed'
        AND json_extract(NEW.snapshot_json, '$.status') = 'withdrawn')
      OR (json_extract(NEW.snapshot_json, '$.change.type') = 'designated'
        AND json_extract(previous.snapshot_json, '$.status') = 'proposed'
        AND json_extract(NEW.snapshot_json, '$.status') = 'designated')
      OR (json_extract(NEW.snapshot_json, '$.change.type') = 'acknowledged'
        AND json_extract(previous.snapshot_json, '$.status') = 'designated'
        AND json_type(previous.snapshot_json, '$.acknowledged_on') = 'null'
        AND json_type(NEW.snapshot_json, '$.acknowledged_on') = 'text'
        AND json_extract(NEW.snapshot_json, '$.status') = 'designated')
      OR (json_extract(NEW.snapshot_json, '$.change.type') = 'release_proposed'
        AND json_extract(previous.snapshot_json, '$.status') = 'designated'
        AND json_extract(NEW.snapshot_json, '$.status') = 'release_proposed')
      OR (json_extract(NEW.snapshot_json, '$.change.type') = 'release_withdrawn'
        AND json_extract(previous.snapshot_json, '$.status') = 'release_proposed'
        AND json_extract(NEW.snapshot_json, '$.status') = 'designated')
      OR (json_extract(NEW.snapshot_json, '$.change.type') = 'released'
        AND json_extract(previous.snapshot_json, '$.status') = 'release_proposed'
        AND json_extract(NEW.snapshot_json, '$.status') = 'released')
    )
    AND (json_extract(NEW.snapshot_json, '$.change.type') = 'acknowledged'
      OR json_extract(previous.snapshot_json, '$.acknowledged_on') IS json_extract(NEW.snapshot_json, '$.acknowledged_on'))
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:whistleblowing_designation_transition_invalid'); END;
--> statement-breakpoint
CREATE TABLE _stage_whistleblowing_exclusion_revisions AS SELECT * FROM whistleblowing_exclusion_revisions;
--> statement-breakpoint
DROP TABLE whistleblowing_exclusion_revisions;
--> statement-breakpoint
CREATE TABLE whistleblowing_exclusion_revisions (
  record_id TEXT NOT NULL CHECK (length(record_id) = 36),
  revision INTEGER NOT NULL CHECK (revision IN (1, 2)),
  actor_account_id TEXT NOT NULL REFERENCES system_accounts(id) ON DELETE RESTRICT,
  request_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) = 36),
  recorded_at TEXT NOT NULL,
  snapshot_json TEXT NOT NULL CHECK (json_valid(snapshot_json)),
  PRIMARY KEY (record_id, revision),
  UNIQUE (actor_account_id, idempotency_key),
  CHECK (json_extract(snapshot_json, '$.id') IS record_id),
  CHECK (json_extract(snapshot_json, '$.expected_revision') IS revision - 1),
  CHECK (typeof(json_extract(snapshot_json, '$.report_id')) = 'text' AND length(json_extract(snapshot_json, '$.report_id')) = 36),
  CHECK (typeof(json_extract(snapshot_json, '$.employee_id')) = 'text' AND length(json_extract(snapshot_json, '$.employee_id')) BETWEEN 1 AND 128 AND json_extract(snapshot_json, '$.employee_id') NOT GLOB ('*[' || char(9,45,13,32,160,5760,8192,45,8202,8232,8233,8239,8287,12288,65279) || ']*')),
  CHECK (json_extract(snapshot_json, '$.basis') IN ('self_declared', 'recorded')),
  CHECK ((revision = 1) = (json_extract(snapshot_json, '$.status') IS 'excluded')),
  CHECK (revision = 1 OR json_extract(snapshot_json, '$.status') IS 'lifted'),
  CHECK (coalesce(json_type(snapshot_json, '$.sealed') = 'object'
    AND json_extract(snapshot_json, '$.sealed.v') IS 1
    AND json_type(snapshot_json, '$.sealed.kid') = 'integer'
    AND json_extract(snapshot_json, '$.sealed.kid') BETWEEN 1 AND 2147483647
    AND json_type(snapshot_json, '$.sealed.iv') = 'text' AND length(json_extract(snapshot_json, '$.sealed.iv')) = 16
    AND json_type(snapshot_json, '$.sealed.ct') = 'text' AND length(json_extract(snapshot_json, '$.sealed.ct')) >= 24, 0))
);
--> statement-breakpoint
INSERT INTO whistleblowing_exclusion_revisions SELECT * FROM _stage_whistleblowing_exclusion_revisions;
--> statement-breakpoint
DROP TABLE _stage_whistleblowing_exclusion_revisions;
--> statement-breakpoint
CREATE INDEX whistleblowing_exclusion_report ON whistleblowing_exclusion_revisions(
  json_extract(snapshot_json, '$.report_id'), json_extract(snapshot_json, '$.employee_id')
);
--> statement-breakpoint
CREATE TRIGGER whistleblowing_exclusion_fields BEFORE INSERT ON whistleblowing_exclusion_revisions
WHEN EXISTS (
  SELECT 1 FROM json_each(NEW.snapshot_json)
  WHERE key NOT IN ('id', 'expected_revision', 'report_id', 'employee_id', 'basis', 'status', 'sealed')
) OR EXISTS (
  SELECT 1 FROM json_each(NEW.snapshot_json, '$.sealed') WHERE key NOT IN ('v', 'kid', 'iv', 'ct')
)
BEGIN SELECT raise(ABORT, 'whistleblowing_plaintext_rejected'); END;
--> statement-breakpoint
CREATE TRIGGER whistleblowing_exclusion_no_update BEFORE UPDATE ON whistleblowing_exclusion_revisions
WHEN NOT coalesce(
    NEW.record_id IS OLD.record_id
    AND NEW.revision IS OLD.revision
    AND NEW.actor_account_id IS OLD.actor_account_id
    AND NEW.request_id IS OLD.request_id
    AND NEW.idempotency_key IS OLD.idempotency_key
    AND NEW.recorded_at IS OLD.recorded_at
    AND json_extract(NEW.snapshot_json, '$.sealed.kid') > json_extract(OLD.snapshot_json, '$.sealed.kid')
    AND json_remove(NEW.snapshot_json, '$.sealed') IS json_remove(OLD.snapshot_json, '$.sealed')
    AND NOT EXISTS (SELECT 1 FROM json_each(NEW.snapshot_json, '$.sealed') WHERE key NOT IN ('v', 'kid', 'iv', 'ct'))
  , 0)
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER whistleblowing_exclusion_no_delete BEFORE DELETE ON whistleblowing_exclusion_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER whistleblowing_exclusion_first BEFORE INSERT ON whistleblowing_exclusion_revisions
WHEN NEW.revision = 1 AND (
  NOT EXISTS (SELECT 1 FROM whistleblowing_reports WHERE id = json_extract(NEW.snapshot_json, '$.report_id'))
  OR EXISTS (
    SELECT 1 FROM whistleblowing_exclusion_revisions other
    WHERE json_extract(other.snapshot_json, '$.report_id') = json_extract(NEW.snapshot_json, '$.report_id')
      AND json_extract(other.snapshot_json, '$.employee_id') = json_extract(NEW.snapshot_json, '$.employee_id')
      AND other.revision = 1
      AND NOT EXISTS (
        SELECT 1 FROM whistleblowing_exclusion_revisions lifted
        WHERE lifted.record_id = other.record_id AND lifted.revision = 2
      )
  )
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:whistleblowing_exclusion_exists'); END;
--> statement-breakpoint
CREATE TRIGGER whistleblowing_exclusion_lift BEFORE INSERT ON whistleblowing_exclusion_revisions
WHEN NEW.revision = 2 AND NOT EXISTS (
  SELECT 1 FROM whistleblowing_exclusion_revisions previous
  WHERE previous.record_id = NEW.record_id AND previous.revision = 1
    AND json_extract(previous.snapshot_json, '$.report_id') IS json_extract(NEW.snapshot_json, '$.report_id')
    AND json_extract(previous.snapshot_json, '$.employee_id') IS json_extract(NEW.snapshot_json, '$.employee_id')
    AND json_extract(previous.snapshot_json, '$.basis') IS json_extract(NEW.snapshot_json, '$.basis')
    AND json_extract(previous.snapshot_json, '$.basis') = 'recorded'
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:whistleblowing_exclusion_transition_invalid'); END;
--> statement-breakpoint
CREATE TABLE _stage_inquiry_harassment_revisions AS SELECT * FROM inquiry_harassment_revisions;
--> statement-breakpoint
DROP TABLE inquiry_harassment_revisions;
--> statement-breakpoint
CREATE TABLE inquiry_harassment_revisions (
  record_id TEXT NOT NULL CHECK (length(record_id) = 36),
  revision INTEGER NOT NULL CHECK (revision IN (1, 2)),
  actor_account_id TEXT NOT NULL REFERENCES system_accounts(id) ON DELETE RESTRICT,
  request_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) = 36),
  recorded_at TEXT NOT NULL,
  snapshot_json TEXT NOT NULL CHECK (json_valid(snapshot_json)),
  PRIMARY KEY (record_id, revision),
  UNIQUE (actor_account_id, idempotency_key),
  CHECK (json_extract(snapshot_json, '$.id') IS record_id),
  CHECK (json_extract(snapshot_json, '$.expected_revision') IS revision - 1),
  CHECK (json_type(snapshot_json, '$.reason') IS 'null' OR (typeof(json_extract(snapshot_json, '$.reason')) = 'text' AND length(json_extract(snapshot_json, '$.reason')) BETWEEN 1 AND 3000)),
  CHECK (typeof(json_extract(snapshot_json, '$.inquiry_id')) = 'text' AND length(json_extract(snapshot_json, '$.inquiry_id')) = 36),
  CHECK (json_extract(snapshot_json, '$.raised_on') GLOB '[12][0-9][0-9][0-9]-[01][0-9]-[0-3][0-9]'),
  CHECK (typeof(json_extract(snapshot_json, '$.raised_by_employee_id')) = 'text' AND length(json_extract(snapshot_json, '$.raised_by_employee_id')) BETWEEN 1 AND 128 AND json_extract(snapshot_json, '$.raised_by_employee_id') NOT GLOB ('*[' || char(9,45,13,32,160,5760,8192,45,8202,8232,8233,8239,8287,12288,65279) || ']*')),
  CHECK ((revision = 1 AND json_extract(snapshot_json, '$.action') = 'flagged') OR (revision = 2 AND json_extract(snapshot_json, '$.action') = 'escalated')),
  CHECK ((json_extract(snapshot_json, '$.action') = 'escalated') = (json_type(snapshot_json, '$.escalated_to') = 'text'))
);
--> statement-breakpoint
INSERT INTO inquiry_harassment_revisions SELECT * FROM _stage_inquiry_harassment_revisions;
--> statement-breakpoint
DROP TABLE _stage_inquiry_harassment_revisions;
--> statement-breakpoint
CREATE INDEX inquiry_harassment_inquiry ON inquiry_harassment_revisions(json_extract(snapshot_json, '$.inquiry_id'));
--> statement-breakpoint
CREATE TRIGGER inquiry_harassment_revision_append BEFORE INSERT ON inquiry_harassment_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM inquiry_harassment_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER inquiry_harassment_revision_no_delete BEFORE DELETE ON inquiry_harassment_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER inquiry_harassment_revision_no_update BEFORE UPDATE ON inquiry_harassment_revisions
WHEN NOT (
  EXISTS (SELECT 1 FROM inquiry_erasures WHERE inquiry_id = json_extract(OLD.snapshot_json, '$.inquiry_id'))
  AND NEW.record_id IS OLD.record_id AND NEW.revision IS OLD.revision
  AND NEW.actor_account_id IS OLD.actor_account_id AND NEW.request_id IS OLD.request_id
  AND NEW.idempotency_key IS OLD.idempotency_key AND NEW.recorded_at IS OLD.recorded_at
  AND NEW.snapshot_json IS json_replace(OLD.snapshot_json, '$.reason', NULL)
)
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER inquiry_harassment_text BEFORE INSERT ON inquiry_harassment_revisions
WHEN json_type(NEW.snapshot_json, '$.reason') IS NOT 'text'
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inquiry_text_required'); END;
--> statement-breakpoint
CREATE TRIGGER inquiry_harassment_subject BEFORE INSERT ON inquiry_harassment_revisions
WHEN EXISTS (SELECT 1 FROM inquiry_erasures WHERE inquiry_id = json_extract(NEW.snapshot_json, '$.inquiry_id'))
  OR NOT EXISTS (SELECT 1 FROM inquiry_revisions WHERE record_id = json_extract(NEW.snapshot_json, '$.inquiry_id'))
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inquiry_harassment_subject_unknown'); END;
--> statement-breakpoint
CREATE TRIGGER inquiry_harassment_subject_fixed BEFORE INSERT ON inquiry_harassment_revisions
WHEN NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM inquiry_harassment_revisions first
  WHERE first.record_id = NEW.record_id AND first.revision = 1
    AND json_extract(first.snapshot_json, '$.inquiry_id') IS json_extract(NEW.snapshot_json, '$.inquiry_id')
    AND json_extract(first.snapshot_json, '$.raised_on') IS json_extract(NEW.snapshot_json, '$.raised_on')
    AND json_extract(first.snapshot_json, '$.raised_by_employee_id') IS json_extract(NEW.snapshot_json, '$.raised_by_employee_id')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inquiry_harassment_subject_fixed'); END;
--> statement-breakpoint
CREATE TRIGGER inquiry_harassment_once BEFORE INSERT ON inquiry_harassment_revisions
WHEN NEW.revision = 1 AND EXISTS (
  SELECT 1 FROM inquiry_harassment_revisions other
  WHERE json_extract(other.snapshot_json, '$.inquiry_id') = json_extract(NEW.snapshot_json, '$.inquiry_id')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inquiry_harassment_exists'); END;

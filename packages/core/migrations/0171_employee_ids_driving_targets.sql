-- 従業員の識別子だけを会社の台帳に合わせる。元の版、監査の参照、行の順を維持する。
-- 追記や最新の目標版の検査は、過去の版をすべて写し終えてから戻す。
CREATE TABLE driving_manager_revisions_next (
  record_id TEXT NOT NULL CHECK (length(record_id) = 36),
  revision INTEGER NOT NULL CHECK (revision > 0),
  actor_account_id TEXT NOT NULL REFERENCES system_accounts(id) ON DELETE RESTRICT,
  request_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) = 36),
  recorded_at TEXT NOT NULL,
  snapshot_json TEXT NOT NULL CHECK (json_valid(snapshot_json)),
  PRIMARY KEY (record_id, revision),
  UNIQUE (actor_account_id, idempotency_key),
  CHECK (coalesce(json_extract(snapshot_json, '$.id') IS record_id, 0)),
  CHECK (coalesce(json_extract(snapshot_json, '$.expected_revision') IS revision - 1, 0)),
  CHECK (coalesce((revision = 1) = (json_type(snapshot_json, '$.reason') = 'null'), 0)),
  CHECK (coalesce(json_extract(snapshot_json, '$.role') IN ('manager', 'deputy'), 0)),
  CHECK (coalesce(json_type(snapshot_json, '$.employee_id') IS 'text'
      AND length(json_extract(snapshot_json, '$.employee_id')) BETWEEN 1 AND 128
      AND json_extract(snapshot_json, '$.employee_id') NOT GLOB ('*[' || char(9,45,13,32,160,5760,8192,45,8202,8232,8233,8239,8287,12288,65279) || ']*'), 0)),
  CHECK (coalesce(typeof(json_extract(snapshot_json, '$.home_base')) = 'text' AND length(json_extract(snapshot_json, '$.home_base')) BETWEEN 1 AND 200, 0)),
  CHECK (coalesce(date(json_extract(snapshot_json, '$.starts_on')) IS json_extract(snapshot_json, '$.starts_on'), 0)),
  CHECK (json_type(snapshot_json, '$.ends_on') = 'null' OR coalesce(date(json_extract(snapshot_json, '$.ends_on')) IS json_extract(snapshot_json, '$.ends_on')
    AND json_extract(snapshot_json, '$.ends_on') >= json_extract(snapshot_json, '$.starts_on'), 0)),
  CHECK (json_type(snapshot_json, '$.appointment_notice') = 'null' OR coalesce(date(json_extract(snapshot_json, '$.appointment_notice.notified_on')) IS json_extract(snapshot_json, '$.appointment_notice.notified_on')
    AND length(json_extract(snapshot_json, '$.appointment_notice.reference')) BETWEEN 1 AND 200, 0)),
  CHECK (json_type(snapshot_json, '$.dismissal_notice') = 'null' OR coalesce(json_type(snapshot_json, '$.ends_on') = 'text'
    AND date(json_extract(snapshot_json, '$.dismissal_notice.notified_on')) IS json_extract(snapshot_json, '$.dismissal_notice.notified_on')
    AND length(json_extract(snapshot_json, '$.dismissal_notice.reference')) BETWEEN 1 AND 200, 0)),
  CHECK (coalesce(json_extract(snapshot_json, '$.status') IN ('designated', 'voided'), 0)),
  CHECK (coalesce(revision > 1 OR json_extract(snapshot_json, '$.status') = 'designated', 0))
);
--> statement-breakpoint
INSERT INTO driving_manager_revisions_next (rowid, record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json)
SELECT rowid, record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json FROM driving_manager_revisions;
--> statement-breakpoint
CREATE TABLE driving_detector_maintenance_revisions_next (
  record_id TEXT NOT NULL CHECK (length(record_id) = 36),
  revision INTEGER NOT NULL CHECK (revision > 0),
  actor_account_id TEXT NOT NULL REFERENCES system_accounts(id) ON DELETE RESTRICT,
  request_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) = 36),
  recorded_at TEXT NOT NULL,
  snapshot_json TEXT NOT NULL CHECK (json_valid(snapshot_json)),
  PRIMARY KEY (record_id, revision),
  UNIQUE (actor_account_id, idempotency_key),
  CHECK (coalesce(json_extract(snapshot_json, '$.id') IS record_id, 0)),
  CHECK (coalesce(json_extract(snapshot_json, '$.expected_revision') IS revision - 1, 0)),
  CHECK (coalesce((revision = 1) = (json_type(snapshot_json, '$.reason') = 'null'), 0)),
  CHECK (coalesce(length(json_extract(snapshot_json, '$.detector_id')) = 36, 0)),
  CHECK (coalesce(date(json_extract(snapshot_json, '$.performed_on')) IS json_extract(snapshot_json, '$.performed_on'), 0)),
  CHECK (coalesce(json_type(snapshot_json, '$.performer_employee_id') IS 'text'
      AND length(json_extract(snapshot_json, '$.performer_employee_id')) BETWEEN 1 AND 128
      AND json_extract(snapshot_json, '$.performer_employee_id') NOT GLOB ('*[' || char(9,45,13,32,160,5760,8192,45,8202,8232,8233,8239,8287,12288,65279) || ']*'), 0)),
  CHECK (coalesce(json_extract(snapshot_json, '$.kind') IN ('operation_check', 'negative_check', 'positive_check', 'repair', 'replacement', 'other'), 0)),
  CHECK (coalesce(json_extract(snapshot_json, '$.result') IN ('working', 'not_working'), 0)),
  CHECK (json_type(snapshot_json, '$.note') = 'null' OR coalesce(typeof(json_extract(snapshot_json, '$.note')) = 'text' AND length(json_extract(snapshot_json, '$.note')) BETWEEN 1 AND 1000, 0)),
  CHECK (coalesce(date(json_extract(snapshot_json, '$.recorded_on')) IS json_extract(snapshot_json, '$.recorded_on'), 0)),
  CHECK (coalesce(json_extract(snapshot_json, '$.performed_on') <= json_extract(snapshot_json, '$.recorded_on'), 0)),
  CHECK (coalesce(json_extract(snapshot_json, '$.status') IN ('recorded', 'voided'), 0)),
  CHECK (coalesce(revision > 1 OR json_extract(snapshot_json, '$.status') = 'recorded', 0))
);
--> statement-breakpoint
INSERT INTO driving_detector_maintenance_revisions_next (rowid, record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json)
SELECT rowid, record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json FROM driving_detector_maintenance_revisions;
--> statement-breakpoint
CREATE TABLE driving_alcohol_check_revisions_next (
  record_id TEXT NOT NULL CHECK (length(record_id) = 36),
  revision INTEGER NOT NULL CHECK (revision > 0),
  actor_account_id TEXT NOT NULL REFERENCES system_accounts(id) ON DELETE RESTRICT,
  request_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) = 36),
  recorded_at TEXT NOT NULL,
  snapshot_json TEXT NOT NULL CHECK (json_valid(snapshot_json)),
  PRIMARY KEY (record_id, revision),
  UNIQUE (actor_account_id, idempotency_key),
  CHECK (coalesce(json_extract(snapshot_json, '$.id') IS record_id, 0)),
  CHECK (coalesce(json_extract(snapshot_json, '$.expected_revision') IS revision - 1, 0)),
  CHECK (coalesce((revision = 1) = (json_type(snapshot_json, '$.reason') = 'null'), 0)),
  CHECK (coalesce(json_extract(snapshot_json, '$.phase') IN ('before', 'after'), 0)),
  CHECK (coalesce(json_type(snapshot_json, '$.driver_employee_id') IS 'text'
      AND length(json_extract(snapshot_json, '$.driver_employee_id')) BETWEEN 1 AND 128
      AND json_extract(snapshot_json, '$.driver_employee_id') NOT GLOB ('*[' || char(9,45,13,32,160,5760,8192,45,8202,8232,8233,8239,8287,12288,65279) || ']*'), 0)),
  CHECK (coalesce(json_type(snapshot_json, '$.checker_employee_id') IS 'text'
      AND length(json_extract(snapshot_json, '$.checker_employee_id')) BETWEEN 1 AND 128
      AND json_extract(snapshot_json, '$.checker_employee_id') NOT GLOB ('*[' || char(9,45,13,32,160,5760,8192,45,8202,8232,8233,8239,8287,12288,65279) || ']*'), 0)),
  CHECK (coalesce(length(json_extract(snapshot_json, '$.vehicle_id')) = 36, 0)),
  CHECK (coalesce(typeof(json_extract(snapshot_json, '$.checked_at')) = 'text' AND julianday(json_extract(snapshot_json, '$.checked_at')) IS NOT NULL, 0)),
  CHECK (coalesce(json_extract(snapshot_json, '$.observation.method') IN ('in_person', 'video', 'voice', 'other'), 0)),
  CHECK (json_type(snapshot_json, '$.detector') = 'null' OR coalesce(length(json_extract(snapshot_json, '$.detector.detector_id')) = 36
    AND json_extract(snapshot_json, '$.detector.result') IN ('present', 'absent'), 0)),
  CHECK (json_type(snapshot_json, '$.instruction') = 'null' OR coalesce(typeof(json_extract(snapshot_json, '$.instruction')) = 'text' AND length(json_extract(snapshot_json, '$.instruction')) BETWEEN 1 AND 1000, 0)),
  CHECK (coalesce(date(json_extract(snapshot_json, '$.recorded_on')) IS json_extract(snapshot_json, '$.recorded_on'), 0)),
  CHECK (coalesce(json_extract(snapshot_json, '$.status') IN ('recorded', 'voided'), 0)),
  CHECK (coalesce(revision > 1 OR json_extract(snapshot_json, '$.status') = 'recorded', 0))
);
--> statement-breakpoint
INSERT INTO driving_alcohol_check_revisions_next (rowid, record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json)
SELECT rowid, record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json FROM driving_alcohol_check_revisions;
--> statement-breakpoint
CREATE TABLE driving_log_revisions_next (
  record_id TEXT NOT NULL CHECK (length(record_id) = 36),
  revision INTEGER NOT NULL CHECK (revision > 0),
  actor_account_id TEXT NOT NULL REFERENCES system_accounts(id) ON DELETE RESTRICT,
  request_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) = 36),
  recorded_at TEXT NOT NULL,
  snapshot_json TEXT NOT NULL CHECK (json_valid(snapshot_json)),
  PRIMARY KEY (record_id, revision),
  UNIQUE (actor_account_id, idempotency_key),
  CHECK (coalesce(json_extract(snapshot_json, '$.id') IS record_id, 0)),
  CHECK (coalesce(json_extract(snapshot_json, '$.expected_revision') IS revision - 1, 0)),
  CHECK (coalesce((revision = 1) = (json_type(snapshot_json, '$.reason') = 'null'), 0)),
  CHECK (coalesce(json_type(snapshot_json, '$.driver_employee_id') IS 'text'
      AND length(json_extract(snapshot_json, '$.driver_employee_id')) BETWEEN 1 AND 128
      AND json_extract(snapshot_json, '$.driver_employee_id') NOT GLOB ('*[' || char(9,45,13,32,160,5760,8192,45,8202,8232,8233,8239,8287,12288,65279) || ']*'), 0)),
  CHECK (coalesce(length(json_extract(snapshot_json, '$.vehicle_id')) = 36, 0)),
  CHECK (coalesce(typeof(json_extract(snapshot_json, '$.started_at')) = 'text' AND julianday(json_extract(snapshot_json, '$.started_at')) IS NOT NULL, 0)),
  CHECK (coalesce(typeof(json_extract(snapshot_json, '$.ended_at')) = 'text' AND julianday(json_extract(snapshot_json, '$.ended_at')) IS NOT NULL, 0)),
  CHECK (coalesce(julianday(json_extract(snapshot_json, '$.started_at')) < julianday(json_extract(snapshot_json, '$.ended_at')), 0)),
  CHECK (json_type(snapshot_json, '$.distance_km') = 'null' OR coalesce(json_type(snapshot_json, '$.distance_km') IN ('integer', 'real')
    AND json_extract(snapshot_json, '$.distance_km') BETWEEN 0 AND 100000, 0)),
  CHECK (coalesce(date(json_extract(snapshot_json, '$.recorded_on')) IS json_extract(snapshot_json, '$.recorded_on'), 0)),
  CHECK (coalesce(json_extract(snapshot_json, '$.status') IN ('recorded', 'voided'), 0)),
  CHECK (coalesce(revision > 1 OR json_extract(snapshot_json, '$.status') = 'recorded', 0))
);
--> statement-breakpoint
INSERT INTO driving_log_revisions_next (rowid, record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json)
SELECT rowid, record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json FROM driving_log_revisions;
--> statement-breakpoint
CREATE TABLE driving_activity_revisions_next (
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
  CHECK (CASE WHEN revision = 1 THEN json_type(snapshot_json, '$.reason') IS 'null'
    ELSE json_type(snapshot_json, '$.reason') IS 'text' AND length(trim(json_extract(snapshot_json, '$.reason'))) > 0 END),
  CHECK (json_type(snapshot_json, '$.driver_employee_id') IS 'text'
      AND length(json_extract(snapshot_json, '$.driver_employee_id')) BETWEEN 1 AND 128
      AND json_extract(snapshot_json, '$.driver_employee_id') NOT GLOB ('*[' || char(9,45,13,32,160,5760,8192,45,8202,8232,8233,8239,8287,12288,65279) || ']*')),
  CHECK (json_type(snapshot_json, '$.recorded_on') IS 'text' AND date(json_extract(snapshot_json, '$.recorded_on')) IS json_extract(snapshot_json, '$.recorded_on')),
  CHECK (coalesce(json_extract(snapshot_json, '$.status') = 'recorded' OR
    (revision > 1 AND json_extract(snapshot_json, '$.status') = 'voided'), 0)),
  CHECK (coalesce(CASE json_extract(snapshot_json, '$.kind')
    WHEN 'plan' THEN length(json_extract(snapshot_json, '$.vehicle_id')) = 36
      AND julianday(json_extract(snapshot_json, '$.started_at')) < julianday(json_extract(snapshot_json, '$.ended_at'))
      AND (json_type(snapshot_json, '$.relief_driver_employee_id') IS 'null'
        OR (json_type(snapshot_json, '$.relief_driver_employee_id') IS 'text'
      AND length(json_extract(snapshot_json, '$.relief_driver_employee_id')) BETWEEN 1 AND 128
      AND json_extract(snapshot_json, '$.relief_driver_employee_id') NOT GLOB ('*[' || char(9,45,13,32,160,5760,8192,45,8202,8232,8233,8239,8287,12288,65279) || ']*')
          AND json_extract(snapshot_json, '$.relief_driver_employee_id') <> json_extract(snapshot_json, '$.driver_employee_id')))
    WHEN 'roll_call' THEN length(json_extract(snapshot_json, '$.vehicle_id')) = 36
      AND julianday(json_extract(snapshot_json, '$.conducted_at')) IS NOT NULL
      AND json_extract(snapshot_json, '$.decision') IN ('proceed','hold','cancel')
    WHEN 'training' THEN json_type(snapshot_json, '$.instructor_employee_id') IS 'text'
      AND length(json_extract(snapshot_json, '$.instructor_employee_id')) BETWEEN 1 AND 128
      AND json_extract(snapshot_json, '$.instructor_employee_id') NOT GLOB ('*[' || char(9,45,13,32,160,5760,8192,45,8202,8232,8233,8239,8287,12288,65279) || ']*')
      AND julianday(json_extract(snapshot_json, '$.started_at')) < julianday(json_extract(snapshot_json, '$.ended_at'))
  END, 0))
);
--> statement-breakpoint
INSERT INTO driving_activity_revisions_next (rowid, record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json)
SELECT rowid, record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json FROM driving_activity_revisions;
--> statement-breakpoint
CREATE TABLE target_revisions_next (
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
    (json_type(snapshot_json, '$.scope.employee_id') IS 'text'
      AND length(json_extract(snapshot_json, '$.scope.employee_id')) BETWEEN 1 AND 128
      AND json_extract(snapshot_json, '$.scope.employee_id') NOT GLOB ('*[' || char(9,45,13,32,160,5760,8192,45,8202,8232,8233,8239,8287,12288,65279) || ']*'))
  ),
  CHECK (json_type(snapshot_json, '$.owner_id') IS 'text'
      AND length(json_extract(snapshot_json, '$.owner_id')) BETWEEN 1 AND 128
      AND json_extract(snapshot_json, '$.owner_id') NOT GLOB ('*[' || char(9,45,13,32,160,5760,8192,45,8202,8232,8233,8239,8287,12288,65279) || ']*')),
  CHECK (json_type(snapshot_json, '$.created_by') IS 'text'
      AND length(json_extract(snapshot_json, '$.created_by')) BETWEEN 1 AND 128
      AND json_extract(snapshot_json, '$.created_by') NOT GLOB ('*[' || char(9,45,13,32,160,5760,8192,45,8202,8232,8233,8239,8287,12288,65279) || ']*')),
  CHECK (json_extract(snapshot_json, '$.starts_on') GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  CHECK (json_extract(snapshot_json, '$.ends_on') GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
  CHECK (json_extract(snapshot_json, '$.starts_on') <= json_extract(snapshot_json, '$.ends_on')),
  CHECK (typeof(json_extract(snapshot_json, '$.amount_yen')) = 'integer' AND json_extract(snapshot_json, '$.amount_yen') >= 0),
  CHECK (json_type(snapshot_json, '$.visibility.viewer_ids') = 'array'),
  CHECK (json_type(snapshot_json, '$.objective') IN ('null', 'object'))
);
--> statement-breakpoint
INSERT INTO target_revisions_next (rowid, record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json)
SELECT rowid, record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json FROM target_revisions;
--> statement-breakpoint
CREATE TABLE target_snapshot_revisions_next (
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
  CHECK (json_type(snapshot_json, '$.taken_by') IS 'text'
      AND length(json_extract(snapshot_json, '$.taken_by')) BETWEEN 1 AND 128
      AND json_extract(snapshot_json, '$.taken_by') NOT GLOB ('*[' || char(9,45,13,32,160,5760,8192,45,8202,8232,8233,8239,8287,12288,65279) || ']*')),
  CHECK (json_extract(snapshot_json, '$.outlook.target.id') IS json_extract(snapshot_json, '$.target_id')),
  CHECK (json_extract(snapshot_json, '$.outlook.target.revision') IS json_extract(snapshot_json, '$.target_revision')),
  CHECK (json_type(snapshot_json, '$.outlook.forecast.lines') = 'array'),
  CHECK (json_type(snapshot_json, '$.outlook.actual.lines') = 'array')
);
--> statement-breakpoint
INSERT INTO target_snapshot_revisions_next (rowid, record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json)
SELECT rowid, record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json FROM target_snapshot_revisions;
--> statement-breakpoint
DROP TABLE driving_manager_revisions;
--> statement-breakpoint
ALTER TABLE driving_manager_revisions_next RENAME TO driving_manager_revisions;
--> statement-breakpoint
DROP TABLE driving_detector_maintenance_revisions;
--> statement-breakpoint
ALTER TABLE driving_detector_maintenance_revisions_next RENAME TO driving_detector_maintenance_revisions;
--> statement-breakpoint
DROP TABLE driving_alcohol_check_revisions;
--> statement-breakpoint
ALTER TABLE driving_alcohol_check_revisions_next RENAME TO driving_alcohol_check_revisions;
--> statement-breakpoint
DROP TABLE driving_log_revisions;
--> statement-breakpoint
ALTER TABLE driving_log_revisions_next RENAME TO driving_log_revisions;
--> statement-breakpoint
DROP TABLE driving_activity_revisions;
--> statement-breakpoint
ALTER TABLE driving_activity_revisions_next RENAME TO driving_activity_revisions;
--> statement-breakpoint
DROP TRIGGER target_snapshot_current;
--> statement-breakpoint
DROP TABLE target_revisions;
--> statement-breakpoint
ALTER TABLE target_revisions_next RENAME TO target_revisions;
--> statement-breakpoint
DROP TABLE target_snapshot_revisions;
--> statement-breakpoint
ALTER TABLE target_snapshot_revisions_next RENAME TO target_snapshot_revisions;
--> statement-breakpoint
CREATE INDEX driving_manager_employee
ON driving_manager_revisions(json_extract(snapshot_json, '$.employee_id'));
--> statement-breakpoint
CREATE TRIGGER driving_manager_revision_append BEFORE INSERT ON driving_manager_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM driving_manager_revisions WHERE record_id = NEW.record_id), 0) + 1
  OR EXISTS (
    SELECT 1 FROM driving_manager_revisions previous
    WHERE previous.record_id = NEW.record_id AND previous.revision = NEW.revision - 1
      AND (json_extract(previous.snapshot_json, '$.status') = 'voided'
        OR json_extract(previous.snapshot_json, '$.role') IS NOT json_extract(NEW.snapshot_json, '$.role')
        OR json_extract(previous.snapshot_json, '$.employee_id') IS NOT json_extract(NEW.snapshot_json, '$.employee_id')
        OR json_extract(previous.snapshot_json, '$.home_base') IS NOT json_extract(NEW.snapshot_json, '$.home_base'))
  )
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER driving_manager_no_update BEFORE UPDATE ON driving_manager_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER driving_manager_no_delete BEFORE DELETE ON driving_manager_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE INDEX driving_detector_maintenance_detector
ON driving_detector_maintenance_revisions(json_extract(snapshot_json, '$.detector_id'));
--> statement-breakpoint
CREATE TRIGGER driving_detector_maintenance_revision_append BEFORE INSERT ON driving_detector_maintenance_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM driving_detector_maintenance_revisions WHERE record_id = NEW.record_id), 0) + 1
  OR NOT EXISTS (SELECT 1 FROM driving_detector_revisions detector
    WHERE detector.record_id = json_extract(NEW.snapshot_json, '$.detector_id'))
  OR EXISTS (
    SELECT 1 FROM driving_detector_maintenance_revisions previous
    WHERE previous.record_id = NEW.record_id AND previous.revision = NEW.revision - 1
      AND (json_extract(previous.snapshot_json, '$.status') = 'voided'
        OR json_extract(previous.snapshot_json, '$.detector_id') IS NOT json_extract(NEW.snapshot_json, '$.detector_id'))
  )
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER driving_detector_maintenance_no_update BEFORE UPDATE ON driving_detector_maintenance_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER driving_detector_maintenance_no_delete BEFORE DELETE ON driving_detector_maintenance_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE INDEX driving_alcohol_check_driver
ON driving_alcohol_check_revisions(json_extract(snapshot_json, '$.driver_employee_id'));
--> statement-breakpoint
CREATE TRIGGER driving_alcohol_check_revision_append BEFORE INSERT ON driving_alcohol_check_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM driving_alcohol_check_revisions WHERE record_id = NEW.record_id), 0) + 1
  OR (json_type(NEW.snapshot_json, '$.detector') = 'object' AND NOT EXISTS (SELECT 1 FROM driving_detector_revisions detector
    WHERE detector.record_id = json_extract(NEW.snapshot_json, '$.detector.detector_id')))
  OR EXISTS (
    SELECT 1 FROM driving_alcohol_check_revisions previous
    WHERE previous.record_id = NEW.record_id AND previous.revision = NEW.revision - 1
      AND (json_extract(previous.snapshot_json, '$.status') = 'voided'
        OR json_extract(previous.snapshot_json, '$.phase') IS NOT json_extract(NEW.snapshot_json, '$.phase')
        OR json_extract(previous.snapshot_json, '$.driver_employee_id') IS NOT json_extract(NEW.snapshot_json, '$.driver_employee_id'))
  )
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER driving_alcohol_check_no_update BEFORE UPDATE ON driving_alcohol_check_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER driving_alcohol_check_no_delete BEFORE DELETE ON driving_alcohol_check_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE INDEX driving_log_vehicle
ON driving_log_revisions(json_extract(snapshot_json, '$.vehicle_id'));
--> statement-breakpoint
CREATE TRIGGER driving_log_revision_append BEFORE INSERT ON driving_log_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM driving_log_revisions WHERE record_id = NEW.record_id), 0) + 1
  OR EXISTS (
    SELECT 1 FROM driving_log_revisions previous
    WHERE previous.record_id = NEW.record_id AND previous.revision = NEW.revision - 1
      AND (json_extract(previous.snapshot_json, '$.status') = 'voided'
        OR json_extract(previous.snapshot_json, '$.driver_employee_id') IS NOT json_extract(NEW.snapshot_json, '$.driver_employee_id'))
  )
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER driving_log_no_update BEFORE UPDATE ON driving_log_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER driving_log_no_delete BEFORE DELETE ON driving_log_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE INDEX driving_activity_vehicle ON driving_activity_revisions(json_extract(snapshot_json, '$.vehicle_id'));
--> statement-breakpoint
CREATE INDEX driving_activity_driver ON driving_activity_revisions(json_extract(snapshot_json, '$.driver_employee_id'));
--> statement-breakpoint
CREATE TRIGGER driving_activity_revision_append BEFORE INSERT ON driving_activity_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM driving_activity_revisions WHERE record_id = NEW.record_id), 0) + 1
  OR EXISTS (
    SELECT 1 FROM driving_activity_revisions previous
    WHERE previous.record_id = NEW.record_id AND previous.revision = NEW.revision - 1
      AND (json_extract(previous.snapshot_json, '$.status') = 'voided'
        OR json_extract(previous.snapshot_json, '$.driver_employee_id') IS NOT json_extract(NEW.snapshot_json, '$.driver_employee_id')
        OR json_extract(previous.snapshot_json, '$.kind') IS NOT json_extract(NEW.snapshot_json, '$.kind')
        OR json_extract(previous.snapshot_json, '$.vehicle_id') IS NOT json_extract(NEW.snapshot_json, '$.vehicle_id'))
  )
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER driving_activity_no_update BEFORE UPDATE ON driving_activity_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER driving_activity_no_delete BEFORE DELETE ON driving_activity_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE INDEX target_period ON target_revisions(json_extract(snapshot_json, '$.starts_on'), json_extract(snapshot_json, '$.ends_on'));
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
CREATE INDEX target_snapshot_target ON target_snapshot_revisions(json_extract(snapshot_json, '$.target_id'));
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
CREATE TRIGGER target_no_delete BEFORE DELETE ON target_revisions
WHEN EXISTS (
  SELECT 1 FROM target_snapshot_revisions snapshot
  WHERE json_extract(snapshot.snapshot_json, '$.target_id') = OLD.record_id
)
BEGIN SELECT raise(ABORT, 'catalog_revision_retained:target_referenced'); END;

-- 社用車の台帳と、安全運転管理者の業務の記録。社用車の版、安全運転管理者と副安全運転管理者の選任の版、アルコール検知器と
-- その点検の版、運転の前と後の酒気帯びの有無の確認の版、運転の日誌の版を加える。どれも版を足すだけで、更新と削除を拒否する。
-- 検知器の結果は表示のまま持ち、運転してよいか、要件を備えるか、選任が要る台数かは判定しない。
CREATE TABLE vehicle_revisions (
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
  CHECK (coalesce(typeof(json_extract(snapshot_json, '$.registration_number')) = 'text' AND length(json_extract(snapshot_json, '$.registration_number')) BETWEEN 1 AND 32, 0)),
  CHECK (coalesce(json_extract(snapshot_json, '$.kind') IN ('automobile', 'large_motorcycle', 'standard_motorcycle', 'moped'), 0)),
  CHECK (coalesce(typeof(json_extract(snapshot_json, '$.name')) = 'text' AND length(json_extract(snapshot_json, '$.name')) BETWEEN 1 AND 200, 0)),
  CHECK (coalesce(json_type(snapshot_json, '$.capacity') = 'integer' AND json_extract(snapshot_json, '$.capacity') BETWEEN 1 AND 200, 0)),
  CHECK (coalesce(typeof(json_extract(snapshot_json, '$.home_base')) = 'text' AND length(json_extract(snapshot_json, '$.home_base')) BETWEEN 1 AND 200, 0)),
  CHECK (coalesce(json_extract(snapshot_json, '$.holding') IN ('owned', 'leased', 'other'), 0)),
  CHECK (coalesce(json_extract(snapshot_json, '$.holding') = 'owned' OR json_type(snapshot_json, '$.holding_reference') = 'text', 0)),
  CHECK (json_type(snapshot_json, '$.holding_reference') = 'null' OR coalesce(typeof(json_extract(snapshot_json, '$.holding_reference')) = 'text' AND length(json_extract(snapshot_json, '$.holding_reference')) BETWEEN 1 AND 128, 0)),
  CHECK (json_type(snapshot_json, '$.inspection_expires_on') = 'null' OR coalesce(date(json_extract(snapshot_json, '$.inspection_expires_on')) IS json_extract(snapshot_json, '$.inspection_expires_on'), 0)),
  CHECK (json_type(snapshot_json, '$.compulsory_insurance_expires_on') = 'null' OR coalesce(date(json_extract(snapshot_json, '$.compulsory_insurance_expires_on')) IS json_extract(snapshot_json, '$.compulsory_insurance_expires_on'), 0)),
  CHECK (json_type(snapshot_json, '$.voluntary_insurance_expires_on') = 'null' OR coalesce(date(json_extract(snapshot_json, '$.voluntary_insurance_expires_on')) IS json_extract(snapshot_json, '$.voluntary_insurance_expires_on'), 0)),
  CHECK (coalesce(json_extract(snapshot_json, '$.status') IN ('in_service', 'out_of_service', 'disposed'), 0)),
  CHECK (coalesce(date(json_extract(snapshot_json, '$.effective_on')) IS json_extract(snapshot_json, '$.effective_on'), 0)),
  CHECK (coalesce(revision > 1 OR json_extract(snapshot_json, '$.status') != 'disposed', 0))
);
--> statement-breakpoint
CREATE INDEX vehicle_registration_number
ON vehicle_revisions(json_extract(snapshot_json, '$.registration_number'));
--> statement-breakpoint
-- 手放していない車両どうしで、最新の版の登録番号を重ねない。
CREATE TRIGGER vehicle_registration_unique BEFORE INSERT ON vehicle_revisions
WHEN json_extract(NEW.snapshot_json, '$.status') != 'disposed' AND EXISTS (
  SELECT 1 FROM vehicle_revisions other
  WHERE other.record_id != NEW.record_id
    AND json_extract(other.snapshot_json, '$.registration_number') = json_extract(NEW.snapshot_json, '$.registration_number')
    AND json_extract(other.snapshot_json, '$.status') != 'disposed'
    AND other.revision = (SELECT max(revision) FROM vehicle_revisions latest WHERE latest.record_id = other.record_id)
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:vehicle_registration_in_use'); END;
--> statement-breakpoint
CREATE TRIGGER vehicle_revision_append BEFORE INSERT ON vehicle_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM vehicle_revisions WHERE record_id = NEW.record_id), 0) + 1
  OR EXISTS (
    SELECT 1 FROM vehicle_revisions previous
    WHERE previous.record_id = NEW.record_id AND previous.revision = NEW.revision - 1
      AND (json_extract(previous.snapshot_json, '$.status') = 'disposed'
        OR json_extract(previous.snapshot_json, '$.kind') IS NOT json_extract(NEW.snapshot_json, '$.kind'))
  )
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER vehicle_no_update BEFORE UPDATE ON vehicle_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER vehicle_no_delete BEFORE DELETE ON vehicle_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TABLE driving_manager_revisions (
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
  CHECK (coalesce(length(json_extract(snapshot_json, '$.employee_id')) = 36, 0)),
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
CREATE TABLE driving_detector_revisions (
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
  CHECK (coalesce(typeof(json_extract(snapshot_json, '$.label')) = 'text' AND length(json_extract(snapshot_json, '$.label')) BETWEEN 1 AND 100, 0)),
  CHECK (coalesce(typeof(json_extract(snapshot_json, '$.home_base')) = 'text' AND length(json_extract(snapshot_json, '$.home_base')) BETWEEN 1 AND 200, 0)),
  CHECK (coalesce(json_extract(snapshot_json, '$.status') IN ('in_use', 'retired'), 0)),
  CHECK (coalesce(revision > 1 OR json_extract(snapshot_json, '$.status') = 'in_use', 0))
);
--> statement-breakpoint
CREATE TRIGGER driving_detector_revision_append BEFORE INSERT ON driving_detector_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM driving_detector_revisions WHERE record_id = NEW.record_id), 0) + 1
  OR EXISTS (
    SELECT 1 FROM driving_detector_revisions previous
    WHERE previous.record_id = NEW.record_id AND previous.revision = NEW.revision - 1
      AND (json_extract(previous.snapshot_json, '$.status') = 'retired')
  )
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER driving_detector_no_update BEFORE UPDATE ON driving_detector_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER driving_detector_no_delete BEFORE DELETE ON driving_detector_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TABLE driving_detector_maintenance_revisions (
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
  CHECK (coalesce(length(json_extract(snapshot_json, '$.performer_employee_id')) = 36, 0)),
  CHECK (coalesce(json_extract(snapshot_json, '$.kind') IN ('operation_check', 'negative_check', 'positive_check', 'repair', 'replacement', 'other'), 0)),
  CHECK (coalesce(json_extract(snapshot_json, '$.result') IN ('working', 'not_working'), 0)),
  CHECK (json_type(snapshot_json, '$.note') = 'null' OR coalesce(typeof(json_extract(snapshot_json, '$.note')) = 'text' AND length(json_extract(snapshot_json, '$.note')) BETWEEN 1 AND 1000, 0)),
  CHECK (coalesce(date(json_extract(snapshot_json, '$.recorded_on')) IS json_extract(snapshot_json, '$.recorded_on'), 0)),
  CHECK (coalesce(json_extract(snapshot_json, '$.performed_on') <= json_extract(snapshot_json, '$.recorded_on'), 0)),
  CHECK (coalesce(json_extract(snapshot_json, '$.status') IN ('recorded', 'voided'), 0)),
  CHECK (coalesce(revision > 1 OR json_extract(snapshot_json, '$.status') = 'recorded', 0))
);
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
CREATE TABLE driving_alcohol_check_revisions (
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
  CHECK (coalesce(length(json_extract(snapshot_json, '$.driver_employee_id')) = 36, 0)),
  CHECK (coalesce(length(json_extract(snapshot_json, '$.checker_employee_id')) = 36, 0)),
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
CREATE TABLE driving_log_revisions (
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
  CHECK (coalesce(length(json_extract(snapshot_json, '$.driver_employee_id')) = 36, 0)),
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

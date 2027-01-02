-- 労働安全衛生の従業員IDだけを会社の書式に合わせる。暗号化した内容と監査の行は変更せず、全表の移行後に相互参照するトリガーを戻す。
CREATE TABLE health_designation_revisions_next (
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
  CHECK (coalesce(typeof(json_extract(snapshot_json, '$.employee_id')) = 'text' AND length(json_extract(snapshot_json, '$.employee_id')) BETWEEN 1 AND 128 AND json_extract(snapshot_json, '$.employee_id') NOT GLOB ('*[' || char(9,45,13,32,160,5760,8192,45,8202,8232,8233,8239,8287,12288,65279) || ']*'), 0)),
  CHECK (coalesce(json_extract(snapshot_json, '$.role') IN ('occupational_physician', 'health_supervisor', 'personnel_staff', 'other_staff'), 0)),
  CHECK (coalesce(json_type(snapshot_json, '$.scopes') = 'array' AND json_array_length(snapshot_json, '$.scopes') BETWEEN 1 AND 3, 0)),
  CHECK (coalesce(json_extract(snapshot_json, '$.status') IN ('proposed', 'withdrawn', 'designated', 'released'), 0)),
  CHECK (coalesce(json_type(snapshot_json, '$.acknowledged_on') = 'null'
    OR date(json_extract(snapshot_json, '$.acknowledged_on')) IS json_extract(snapshot_json, '$.acknowledged_on'), 0)),
  CHECK (coalesce(json_extract(snapshot_json, '$.change.type') IN ('proposed', 'withdrawn', 'designated', 'acknowledged', 'released'), 0)),
  CHECK (coalesce((json_extract(snapshot_json, '$.change.type') = 'designated')
    = (json_type(snapshot_json, '$.change.application_number') IS 'integer'), 0)),
  CHECK (coalesce(typeof(json_extract(snapshot_json, '$.reason')) = 'text' AND length(json_extract(snapshot_json, '$.reason')) BETWEEN 1 AND 1000, 0))
);
--> statement-breakpoint
CREATE TABLE health_record_revisions_next (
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
  CHECK (coalesce(json_extract(snapshot_json, '$.type') IN ('checkup', 'interview', 'stress_check_round', 'stress_check_result'), 0)),
  CHECK (coalesce(date(json_extract(snapshot_json, '$.recorded_on')) IS json_extract(snapshot_json, '$.recorded_on'), 0)),
  CHECK (coalesce(json_extract(snapshot_json, '$.status') IN ('recorded', 'voided'), 0)),
  CHECK (coalesce(revision > 1 OR json_extract(snapshot_json, '$.status') = 'recorded', 0)),
  CHECK (coalesce(json_extract(snapshot_json, '$.type') = 'stress_check_round'
    OR (typeof(json_extract(snapshot_json, '$.employee_id')) = 'text' AND length(json_extract(snapshot_json, '$.employee_id')) BETWEEN 1 AND 128 AND json_extract(snapshot_json, '$.employee_id') NOT GLOB ('*[' || char(9,45,13,32,160,5760,8192,45,8202,8232,8233,8239,8287,12288,65279) || ']*')), 0)),
  CHECK (coalesce(json_extract(snapshot_json, '$.type') != 'stress_check_round'
    OR json_type(snapshot_json, '$.employee_id') IS NULL, 0)),
  CHECK (json_extract(snapshot_json, '$.type') = 'stress_check_round' OR coalesce((
    length(json_extract(snapshot_json, '$.result.attachment_id')) = 36
    AND length(json_extract(snapshot_json, '$.result.sha256')) = 64
  ), 0)),
  CHECK (coalesce(json_extract(snapshot_json, '$.type') != 'stress_check_round' OR json_type(snapshot_json, '$.result') IS NULL, 0)),
  CHECK (json_extract(snapshot_json, '$.type') != 'checkup' OR coalesce((
    json_extract(snapshot_json, '$.kind') IN (
      'hiring', 'periodic', 'specific_work', 'special', 'dental', 'instructed', 'submitted', 'self_initiated'
    )
    AND date(json_extract(snapshot_json, '$.examined_on')) IS json_extract(snapshot_json, '$.examined_on')
    AND (json_extract(snapshot_json, '$.kind') IN ('submitted', 'self_initiated'))
      = (json_type(snapshot_json, '$.submitted_on') = 'text')
  ), 0)),
  CHECK (json_extract(snapshot_json, '$.type') != 'interview' OR coalesce((
    json_extract(snapshot_json, '$.basis') IN ('long_hours', 'research_development', 'high_professional', 'stress')
    AND date(json_extract(snapshot_json, '$.conducted_on')) IS json_extract(snapshot_json, '$.conducted_on')
    AND (json_extract(snapshot_json, '$.basis') NOT IN ('long_hours', 'stress')
      OR json_type(snapshot_json, '$.requested_on') = 'text')
    AND (json_extract(snapshot_json, '$.basis') NOT IN ('long_hours', 'research_development')
      OR json_type(snapshot_json, '$.working_time.record_ids') = 'array')
  ), 0)),
  CHECK (json_extract(snapshot_json, '$.type') != 'stress_check_round' OR coalesce((
    date(json_extract(snapshot_json, '$.conducted_from')) IS json_extract(snapshot_json, '$.conducted_from')
    AND date(json_extract(snapshot_json, '$.conducted_to')) IS json_extract(snapshot_json, '$.conducted_to')
    AND json_extract(snapshot_json, '$.conducted_from') <= json_extract(snapshot_json, '$.conducted_to')
    AND json_extract(snapshot_json, '$.implementer') IN ('physician', 'public_health_nurse', 'trained_professional')
  ), 0)),
  CHECK (json_extract(snapshot_json, '$.type') != 'stress_check_result' OR coalesce((
    length(json_extract(snapshot_json, '$.round_id')) = 36
    AND json_extract(snapshot_json, '$.consent.method') IN ('written', 'electronic')
    AND length(json_extract(snapshot_json, '$.consent.evidence.attachment_id')) = 36
    AND date(json_extract(snapshot_json, '$.consent.obtained_on')) IS json_extract(snapshot_json, '$.consent.obtained_on')
    AND date(json_extract(snapshot_json, '$.received_on')) IS json_extract(snapshot_json, '$.received_on')
    AND json_extract(snapshot_json, '$.consent.obtained_on') <= json_extract(snapshot_json, '$.received_on')
  ), 0)),
  CHECK (coalesce(json_type(snapshot_json, '$.sealed') = 'object'
    AND json_extract(snapshot_json, '$.sealed.v') IS 1
    AND json_type(snapshot_json, '$.sealed.kid') = 'integer'
    AND json_extract(snapshot_json, '$.sealed.kid') BETWEEN 1 AND 2147483647
    AND json_type(snapshot_json, '$.sealed.iv') = 'text' AND length(json_extract(snapshot_json, '$.sealed.iv')) = 16
    AND json_type(snapshot_json, '$.sealed.ct') = 'text' AND length(json_extract(snapshot_json, '$.sealed.ct')) >= 24, 0))
);
--> statement-breakpoint
CREATE TABLE health_access_events_next (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
  actor_account_id TEXT NOT NULL REFERENCES system_accounts(id) ON DELETE RESTRICT,
  request_id TEXT NOT NULL CHECK (length(request_id) BETWEEN 1 AND 100),
  occurred_at TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN (
    'listed', 'read', 'recorded', 'audit_read', 'erased', 'retention_read', 'resealed'
  )),
  outcome TEXT NOT NULL CHECK (outcome IN ('succeeded', 'denied')),
  scope TEXT CHECK (scope IS NULL OR scope IN ('checkup', 'interview', 'stress_check')),
  subject_employee_id TEXT CHECK (subject_employee_id IS NULL OR length(subject_employee_id) BETWEEN 1 AND 128 AND subject_employee_id NOT GLOB ('*[' || char(9,45,13,32,160,5760,8192,45,8202,8232,8233,8239,8287,12288,65279) || ']*')),
  records_json TEXT NOT NULL CHECK (
    json_valid(records_json) AND json_type(records_json) = 'array' AND json_array_length(records_json) <= 1000
  ),
  from_key_id INTEGER CHECK (from_key_id IS NULL OR from_key_id BETWEEN 1 AND 2147483647),
  to_key_id INTEGER CHECK (to_key_id IS NULL OR to_key_id BETWEEN 1 AND 2147483647),
  resealed_rows INTEGER CHECK (resealed_rows IS NULL OR resealed_rows > 0),
  CHECK (action != 'resealed' OR (
    outcome = 'succeeded' AND scope IS NULL AND subject_employee_id IS NULL AND json_array_length(records_json) = 0
  )),
  CHECK ((action = 'resealed') = (from_key_id IS NOT NULL)),
  CHECK ((action = 'resealed') = (to_key_id IS NOT NULL)),
  CHECK ((action = 'resealed') = (resealed_rows IS NOT NULL)),
  CHECK (from_key_id IS NULL OR to_key_id > from_key_id)
);
--> statement-breakpoint
CREATE TABLE health_erasures_next (
  record_id TEXT PRIMARY KEY NOT NULL CHECK (length(record_id) = 36),
  record_type TEXT NOT NULL CHECK (record_type IN ('checkup', 'interview', 'stress_check_result')),
  employee_id TEXT NOT NULL CHECK (length(employee_id) BETWEEN 1 AND 128 AND employee_id NOT GLOB ('*[' || char(9,45,13,32,160,5760,8192,45,8202,8232,8233,8239,8287,12288,65279) || ']*')),
  privacy_action_id TEXT NOT NULL CHECK (length(privacy_action_id) = 36),
  retain_until TEXT NOT NULL CHECK (date(retain_until) IS retain_until),
  erased_on TEXT NOT NULL CHECK (date(erased_on) IS erased_on),
  actor_account_id TEXT NOT NULL REFERENCES system_accounts(id) ON DELETE RESTRICT,
  request_id TEXT NOT NULL CHECK (length(request_id) BETWEEN 1 AND 100),
  erased_at TEXT NOT NULL,
  CHECK (erased_on > retain_until)
);
--> statement-breakpoint
CREATE TABLE accident_revisions_next (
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
  CHECK (coalesce(typeof(json_extract(snapshot_json, '$.employee_id')) = 'text' AND length(json_extract(snapshot_json, '$.employee_id')) BETWEEN 1 AND 128 AND json_extract(snapshot_json, '$.employee_id') NOT GLOB ('*[' || char(9,45,13,32,160,5760,8192,45,8202,8232,8233,8239,8287,12288,65279) || ']*'), 0)),
  CHECK (coalesce(typeof(json_extract(snapshot_json, '$.occurred_at')) = 'text', 0)),
  CHECK (coalesce(json_extract(snapshot_json, '$.outcome') IN ('death', 'absence', 'no_absence'), 0)),
  CHECK (json_type(snapshot_json, '$.absence_days') = 'null' OR coalesce((
    json_extract(snapshot_json, '$.outcome') = 'absence'
    AND json_type(snapshot_json, '$.absence_days') = 'integer'
    AND json_extract(snapshot_json, '$.absence_days') >= 1
  ), 0)),
  CHECK (coalesce(date(json_extract(snapshot_json, '$.recorded_on')) IS json_extract(snapshot_json, '$.recorded_on'), 0)),
  CHECK (coalesce(json_extract(snapshot_json, '$.status') IN ('recorded', 'voided'), 0)),
  CHECK (coalesce((revision = 1) = (json_type(snapshot_json, '$.reason') = 'null'), 0)),
  CHECK (coalesce(revision > 1 OR json_extract(snapshot_json, '$.status') = 'recorded', 0))
);
--> statement-breakpoint
INSERT INTO health_designation_revisions_next SELECT * FROM health_designation_revisions;
--> statement-breakpoint
INSERT INTO health_record_revisions_next SELECT * FROM health_record_revisions;
--> statement-breakpoint
INSERT INTO health_access_events_next SELECT * FROM health_access_events;
--> statement-breakpoint
INSERT INTO health_erasures_next SELECT * FROM health_erasures;
--> statement-breakpoint
INSERT INTO accident_revisions_next SELECT * FROM accident_revisions;
--> statement-breakpoint
DROP TRIGGER accident_report_revision_append;
--> statement-breakpoint
DROP TRIGGER committee_members;
--> statement-breakpoint
DROP TABLE health_designation_revisions;
--> statement-breakpoint
DROP TABLE health_record_revisions;
--> statement-breakpoint
DROP TABLE health_access_events;
--> statement-breakpoint
DROP TABLE health_erasures;
--> statement-breakpoint
DROP TABLE accident_revisions;
--> statement-breakpoint
ALTER TABLE health_designation_revisions_next RENAME TO health_designation_revisions;
--> statement-breakpoint
ALTER TABLE health_record_revisions_next RENAME TO health_record_revisions;
--> statement-breakpoint
ALTER TABLE health_access_events_next RENAME TO health_access_events;
--> statement-breakpoint
ALTER TABLE health_erasures_next RENAME TO health_erasures;
--> statement-breakpoint
ALTER TABLE accident_revisions_next RENAME TO accident_revisions;
--> statement-breakpoint
CREATE TRIGGER committee_members BEFORE INSERT ON committee_revisions
WHEN (SELECT count(*) FROM json_each(NEW.snapshot_json, '$.members') WHERE json_extract(value, '$.seat') = 'chair') != 1
  OR (SELECT count(DISTINCT json_extract(value, '$.employee_id')) FROM json_each(NEW.snapshot_json, '$.members'))
    != json_array_length(NEW.snapshot_json, '$.members')
  OR EXISTS (SELECT 1 FROM json_each(NEW.snapshot_json, '$.members')
    WHERE NOT (typeof(json_extract(value, '$.employee_id')) = 'text' AND length(json_extract(value, '$.employee_id')) BETWEEN 1 AND 128 AND json_extract(value, '$.employee_id') NOT GLOB ('*[' || char(9,45,13,32,160,5760,8192,45,8202,8232,8233,8239,8287,12288,65279) || ']*')))
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:committee_members_invalid'); END;
--> statement-breakpoint
CREATE INDEX accident_employee ON accident_revisions(json_extract(snapshot_json, '$.employee_id'));
--> statement-breakpoint
CREATE TRIGGER accident_revision_append BEFORE INSERT ON accident_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM accident_revisions WHERE record_id = NEW.record_id), 0) + 1
  OR EXISTS (
    SELECT 1 FROM accident_revisions previous
    WHERE previous.record_id = NEW.record_id AND previous.revision = NEW.revision - 1
      AND (json_extract(previous.snapshot_json, '$.status') = 'voided'
        OR json_extract(previous.snapshot_json, '$.employee_id') IS NOT json_extract(NEW.snapshot_json, '$.employee_id'))
  )
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER accident_no_update BEFORE UPDATE ON accident_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER accident_no_delete BEFORE DELETE ON accident_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER accident_report_revision_append BEFORE INSERT ON accident_report_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM accident_report_revisions WHERE record_id = NEW.record_id), 0) + 1
  OR (NEW.revision = 1 AND EXISTS (
    SELECT 1 FROM json_each(NEW.snapshot_json, '$.accident_ids') referenced
    WHERE NOT EXISTS (
      SELECT 1 FROM accident_revisions accident
      WHERE accident.record_id = referenced.value
        AND json_extract(accident.snapshot_json, '$.status') = 'recorded'
        AND accident.revision = (SELECT max(revision) FROM accident_revisions latest WHERE latest.record_id = accident.record_id)
    )
  ))
  OR EXISTS (
    SELECT 1 FROM accident_report_revisions previous
    WHERE previous.record_id = NEW.record_id AND previous.revision = NEW.revision - 1
      AND (json_extract(previous.snapshot_json, '$.status') = 'voided'
        OR json_extract(previous.snapshot_json, '$.kind') IS NOT json_extract(NEW.snapshot_json, '$.kind')
        OR json_extract(previous.snapshot_json, '$.accident_ids') IS NOT json_extract(NEW.snapshot_json, '$.accident_ids')
        OR json_extract(previous.snapshot_json, '$.quarter') IS NOT json_extract(NEW.snapshot_json, '$.quarter'))
  )
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE INDEX health_designation_employee
ON health_designation_revisions(json_extract(snapshot_json, '$.employee_id'));
--> statement-breakpoint
CREATE TRIGGER health_designation_scopes BEFORE INSERT ON health_designation_revisions
WHEN EXISTS (
  SELECT 1 FROM json_each(NEW.snapshot_json, '$.scopes') WHERE value NOT IN ('checkup', 'interview', 'stress_check')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:health_designation_scopes_invalid'); END;
--> statement-breakpoint
CREATE TRIGGER health_designation_revision_append BEFORE INSERT ON health_designation_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM health_designation_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER health_designation_no_update BEFORE UPDATE ON health_designation_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER health_designation_no_delete BEFORE DELETE ON health_designation_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER health_designation_first BEFORE INSERT ON health_designation_revisions
WHEN NEW.revision = 1 AND (
  json_extract(NEW.snapshot_json, '$.change.type') IS NOT 'proposed'
  OR json_extract(NEW.snapshot_json, '$.status') IS NOT 'proposed'
  OR json_type(NEW.snapshot_json, '$.acknowledged_on') IS NOT 'null'
  OR EXISTS (
    SELECT 1 FROM health_designation_revisions other
    WHERE json_extract(other.snapshot_json, '$.employee_id') = json_extract(NEW.snapshot_json, '$.employee_id')
      AND other.revision = (SELECT max(revision) FROM health_designation_revisions latest WHERE latest.record_id = other.record_id)
      AND json_extract(other.snapshot_json, '$.status') NOT IN ('withdrawn', 'released')
  )
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:health_designation_open'); END;
--> statement-breakpoint
CREATE TRIGGER health_designation_fixed BEFORE INSERT ON health_designation_revisions
WHEN NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM health_designation_revisions previous
  WHERE previous.record_id = NEW.record_id AND previous.revision = NEW.revision - 1
    AND json_extract(previous.snapshot_json, '$.employee_id') IS json_extract(NEW.snapshot_json, '$.employee_id')
    AND json_extract(previous.snapshot_json, '$.role') IS json_extract(NEW.snapshot_json, '$.role')
    AND json_extract(previous.snapshot_json, '$.scopes') IS json_extract(NEW.snapshot_json, '$.scopes')
    AND (json_type(previous.snapshot_json, '$.acknowledged_on') = 'null'
      OR json_extract(previous.snapshot_json, '$.acknowledged_on') IS json_extract(NEW.snapshot_json, '$.acknowledged_on'))
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:health_designation_content_fixed'); END;
--> statement-breakpoint
CREATE TRIGGER health_designation_transition BEFORE INSERT ON health_designation_revisions
WHEN NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM health_designation_revisions previous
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
      OR (json_extract(NEW.snapshot_json, '$.change.type') = 'released'
        AND json_extract(previous.snapshot_json, '$.status') = 'designated'
        AND json_extract(NEW.snapshot_json, '$.status') = 'released')
    )
    AND (json_extract(NEW.snapshot_json, '$.change.type') = 'acknowledged'
      OR json_extract(previous.snapshot_json, '$.acknowledged_on') IS json_extract(NEW.snapshot_json, '$.acknowledged_on'))
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:health_designation_transition_invalid'); END;
--> statement-breakpoint
CREATE TRIGGER health_erasure_retention BEFORE INSERT ON health_erasures
WHEN NOT EXISTS (
  SELECT 1 FROM health_record_revisions record
  WHERE record.record_id = NEW.record_id
    AND json_extract(record.snapshot_json, '$.type') = NEW.record_type
    AND json_extract(record.snapshot_json, '$.employee_id') = NEW.employee_id
)
  OR NEW.retain_until IS NOT (
    SELECT date(max(json_extract(every.snapshot_json, '$.recorded_on')), '+5 years')
    FROM health_record_revisions every WHERE every.record_id = NEW.record_id
  )
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:health_retention_not_over'); END;
--> statement-breakpoint
CREATE TRIGGER health_erasure_no_update BEFORE UPDATE ON health_erasures
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER health_erasure_no_delete BEFORE DELETE ON health_erasures
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE INDEX health_record_employee ON health_record_revisions(
  json_extract(snapshot_json, '$.employee_id'), json_extract(snapshot_json, '$.type')
);
--> statement-breakpoint
CREATE TRIGGER health_record_fields BEFORE INSERT ON health_record_revisions
WHEN EXISTS (
  SELECT 1 FROM json_each(NEW.snapshot_json) WHERE key NOT IN (
    'id', 'expected_revision', 'type', 'recorded_on', 'status', 'employee_id', 'kind', 'examined_on',
    'submitted_on', 'result', 'basis', 'requested_on', 'conducted_on', 'working_time', 'conducted_from',
    'conducted_to', 'implementer', 'group_analysis', 'authority_report', 'round_id', 'consent', 'received_on',
    'sealed'
  )
) OR EXISTS (
  SELECT 1 FROM json_each(NEW.snapshot_json, '$.sealed') WHERE key NOT IN ('v', 'kid', 'iv', 'ct')
)
BEGIN SELECT raise(ABORT, 'health_record_plaintext_rejected'); END;
--> statement-breakpoint
CREATE TRIGGER health_record_revision_append BEFORE INSERT ON health_record_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM health_record_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER health_record_fixed BEFORE INSERT ON health_record_revisions
WHEN EXISTS (SELECT 1 FROM health_erasures WHERE record_id = NEW.record_id)
  OR (NEW.revision > 1 AND NOT EXISTS (
    SELECT 1 FROM health_record_revisions previous
    WHERE previous.record_id = NEW.record_id AND previous.revision = NEW.revision - 1
      AND json_extract(previous.snapshot_json, '$.status') = 'recorded'
      AND json_extract(previous.snapshot_json, '$.type') IS json_extract(NEW.snapshot_json, '$.type')
      AND json_extract(previous.snapshot_json, '$.employee_id') IS json_extract(NEW.snapshot_json, '$.employee_id')
      AND json_extract(previous.snapshot_json, '$.kind') IS json_extract(NEW.snapshot_json, '$.kind')
      AND json_extract(previous.snapshot_json, '$.examined_on') IS json_extract(NEW.snapshot_json, '$.examined_on')
      AND json_extract(previous.snapshot_json, '$.basis') IS json_extract(NEW.snapshot_json, '$.basis')
      AND json_extract(previous.snapshot_json, '$.round_id') IS json_extract(NEW.snapshot_json, '$.round_id')
  ))
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:health_record_content_fixed'); END;
--> statement-breakpoint
CREATE TRIGGER health_record_round BEFORE INSERT ON health_record_revisions
WHEN json_extract(NEW.snapshot_json, '$.type') = 'stress_check_result' AND NEW.revision = 1 AND NOT EXISTS (
  SELECT 1 FROM health_record_revisions round
  WHERE round.record_id = json_extract(NEW.snapshot_json, '$.round_id')
    AND json_extract(round.snapshot_json, '$.type') = 'stress_check_round'
    AND json_extract(round.snapshot_json, '$.status') = 'recorded'
    AND round.revision = (SELECT max(revision) FROM health_record_revisions latest WHERE latest.record_id = round.record_id)
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:stress_check_round_not_found'); END;
--> statement-breakpoint
CREATE TRIGGER health_record_no_update BEFORE UPDATE ON health_record_revisions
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
CREATE TRIGGER health_record_no_delete BEFORE DELETE ON health_record_revisions
WHEN NOT EXISTS (SELECT 1 FROM health_erasures WHERE record_id = OLD.record_id)
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE INDEX health_access_event_subject ON health_access_events(subject_employee_id);
--> statement-breakpoint
CREATE TRIGGER health_access_event_records BEFORE INSERT ON health_access_events
WHEN EXISTS (
  SELECT 1 FROM json_each(NEW.records_json) record
  WHERE json_type(record.value) != 'object'
    OR EXISTS (SELECT 1 FROM json_each(record.value) WHERE key NOT IN ('type', 'id', 'revision'))
)
BEGIN SELECT raise(ABORT, 'health_access_event_records_invalid'); END;
--> statement-breakpoint
CREATE TRIGGER health_access_event_no_update BEFORE UPDATE ON health_access_events
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER health_access_event_no_delete BEFORE DELETE ON health_access_events
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;

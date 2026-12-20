-- 労働安全衛生の記録。健康の情報の担当者の指定、健康診断、面接指導、ストレスチェックの実施と同意を得て受け取った結果、
-- 健康の記録への読み書きの記録、保存の期間を過ぎた記録の消去、安全委員会と衛生委員会の構成と開催の記録、労働災害と
-- 労働者死傷病報告を出した記録を加える。健康の記録は結果と意見の文を添付の識別子とハッシュだけで持つ。
CREATE TABLE health_designation_revisions (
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
  CHECK (coalesce(typeof(json_extract(snapshot_json, '$.employee_id')) = 'text' AND length(json_extract(snapshot_json, '$.employee_id')) = 36, 0)),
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
-- 最初の版は案で、受諾した日を持たない。同じ従業員に終わっていない指定が二つ並ばない。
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
-- 従業員、立場、受け持つ範囲は変えず、受諾した日は一度決めたら変えない。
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
-- 変更の種類ごとに、前の状態と後の状態の組み合わせを限る。受諾の前の指定は解除だけでき、受諾はまだ受諾していない指定に限る。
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
-- 健康の記録の版。原本は添付の識別子とハッシュで、実施の記録は個人の結果を持たない。措置は医師の意見なしには記録しない。
-- 個人の結果は本人の同意を得た記録と同意の原本を持ち、同意は受け取った日より前。
CREATE TABLE health_record_revisions (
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
  CHECK (coalesce((revision = 1) = (json_type(snapshot_json, '$.reason') = 'null'), 0)),
  CHECK (coalesce(revision > 1 OR json_extract(snapshot_json, '$.status') = 'recorded', 0)),
  CHECK (coalesce(json_extract(snapshot_json, '$.type') = 'stress_check_round'
    OR (typeof(json_extract(snapshot_json, '$.employee_id')) = 'text' AND length(json_extract(snapshot_json, '$.employee_id')) = 36), 0)),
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
    AND json_type(snapshot_json, '$.abnormal_finding') IN ('true', 'false')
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
  CHECK (coalesce(json_extract(snapshot_json, '$.type') NOT IN ('checkup', 'interview')
    OR json_type(snapshot_json, '$.measure') = 'null'
    OR json_type(snapshot_json, '$.opinion') = 'object', 0)),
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
  ), 0))
);
--> statement-breakpoint
CREATE INDEX health_record_employee ON health_record_revisions(
  json_extract(snapshot_json, '$.employee_id'), json_extract(snapshot_json, '$.type')
);
--> statement-breakpoint
CREATE TRIGGER health_record_revision_append BEFORE INSERT ON health_record_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM health_record_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
-- 種類、従業員、誰の何の記録かを決める項目は変えず、取り消した記録と消した記録には版を足さない。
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
-- 個人の結果は、取り消していない実施の記録を指す。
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
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
-- 消去の行がある記録だけを消せる。
CREATE TRIGGER health_record_no_delete BEFORE DELETE ON health_record_revisions
WHEN NOT EXISTS (SELECT 1 FROM health_erasures WHERE record_id = OLD.record_id)
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
-- 健康の記録への読み書きと拒否の記録。Systemの監査とは別に持つ。識別子と版だけを持ち、中身は持たない。
CREATE TABLE health_access_events (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
  actor_account_id TEXT NOT NULL REFERENCES system_accounts(id) ON DELETE RESTRICT,
  request_id TEXT NOT NULL CHECK (length(request_id) BETWEEN 1 AND 100),
  occurred_at TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('listed', 'read', 'recorded', 'audit_read', 'erased', 'retention_read')),
  outcome TEXT NOT NULL CHECK (outcome IN ('succeeded', 'denied')),
  scope TEXT CHECK (scope IS NULL OR scope IN ('checkup', 'interview', 'stress_check')),
  subject_employee_id TEXT CHECK (subject_employee_id IS NULL OR length(subject_employee_id) = 36),
  records_json TEXT NOT NULL CHECK (
    json_valid(records_json) AND json_type(records_json) = 'array' AND json_array_length(records_json) <= 1000
  )
);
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
--> statement-breakpoint
-- 保存の期間を過ぎて消した記録。保存の最後の日は最後の版を記録した日の5年後の同じ月日で、消した日はそれより後。
CREATE TABLE health_erasures (
  record_id TEXT PRIMARY KEY NOT NULL CHECK (length(record_id) = 36),
  record_type TEXT NOT NULL CHECK (record_type IN ('checkup', 'interview', 'stress_check_result')),
  employee_id TEXT NOT NULL CHECK (length(employee_id) = 36),
  privacy_action_id TEXT NOT NULL CHECK (length(privacy_action_id) = 36),
  retain_until TEXT NOT NULL CHECK (date(retain_until) IS retain_until),
  erased_on TEXT NOT NULL CHECK (date(erased_on) IS erased_on),
  actor_account_id TEXT NOT NULL REFERENCES system_accounts(id) ON DELETE RESTRICT,
  request_id TEXT NOT NULL CHECK (length(request_id) BETWEEN 1 AND 100),
  erased_at TEXT NOT NULL,
  CHECK (erased_on > retain_until)
);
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
CREATE TABLE committee_revisions (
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
  CHECK (coalesce(json_extract(snapshot_json, '$.kind') IN ('safety', 'health', 'safety_and_health'), 0)),
  CHECK (coalesce(typeof(json_extract(snapshot_json, '$.name')) = 'text' AND length(json_extract(snapshot_json, '$.name')) BETWEEN 1 AND 200, 0)),
  CHECK (coalesce(json_type(snapshot_json, '$.members') = 'array' AND json_array_length(snapshot_json, '$.members') BETWEEN 1 AND 100, 0)),
  CHECK (coalesce(json_extract(snapshot_json, '$.status') IN ('active', 'dissolved'), 0)),
  CHECK (coalesce((revision = 1) = (json_type(snapshot_json, '$.reason') = 'null'), 0)),
  CHECK (coalesce(revision > 1 OR json_extract(snapshot_json, '$.status') = 'active', 0))
);
--> statement-breakpoint
-- 議長は一人で、委員は従業員の識別子で重ならない。
CREATE TRIGGER committee_members BEFORE INSERT ON committee_revisions
WHEN (SELECT count(*) FROM json_each(NEW.snapshot_json, '$.members') WHERE json_extract(value, '$.seat') = 'chair') != 1
  OR (SELECT count(DISTINCT json_extract(value, '$.employee_id')) FROM json_each(NEW.snapshot_json, '$.members'))
    != json_array_length(NEW.snapshot_json, '$.members')
  OR EXISTS (SELECT 1 FROM json_each(NEW.snapshot_json, '$.members')
    WHERE length(json_extract(value, '$.employee_id')) IS NOT 36)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:committee_members_invalid'); END;
--> statement-breakpoint
CREATE TRIGGER committee_revision_append BEFORE INSERT ON committee_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM committee_revisions WHERE record_id = NEW.record_id), 0) + 1
  OR EXISTS (
    SELECT 1 FROM committee_revisions previous
    WHERE previous.record_id = NEW.record_id AND previous.revision = NEW.revision - 1
      AND (json_extract(previous.snapshot_json, '$.status') = 'dissolved'
        OR json_extract(previous.snapshot_json, '$.kind') IS NOT json_extract(NEW.snapshot_json, '$.kind'))
  )
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER committee_no_update BEFORE UPDATE ON committee_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER committee_no_delete BEFORE DELETE ON committee_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TABLE committee_meeting_revisions (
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
  CHECK (coalesce(length(json_extract(snapshot_json, '$.committee_id')) = 36, 0)),
  CHECK (coalesce(date(json_extract(snapshot_json, '$.held_on')) IS json_extract(snapshot_json, '$.held_on'), 0)),
  CHECK (coalesce(date(json_extract(snapshot_json, '$.recorded_on')) IS json_extract(snapshot_json, '$.recorded_on'), 0)),
  CHECK (coalesce(json_type(snapshot_json, '$.attendee_employee_ids') = 'array'
    AND json_array_length(snapshot_json, '$.attendee_employee_ids') BETWEEN 1 AND 100, 0)),
  CHECK (coalesce(typeof(json_extract(snapshot_json, '$.opinions_and_measures')) = 'text'
    AND length(json_extract(snapshot_json, '$.opinions_and_measures')) BETWEEN 1 AND 10000, 0)),
  CHECK (json_type(snapshot_json, '$.notice') = 'null' OR coalesce((
    json_extract(snapshot_json, '$.notice.method') IN ('posting', 'document', 'electronic')
    AND json_extract(snapshot_json, '$.notice.informed_on') >= json_extract(snapshot_json, '$.held_on')
  ), 0)),
  CHECK (coalesce(json_extract(snapshot_json, '$.status') IN ('recorded', 'voided'), 0)),
  CHECK (coalesce((revision = 1) = (json_type(snapshot_json, '$.reason') = 'null'), 0)),
  CHECK (coalesce(revision > 1 OR json_extract(snapshot_json, '$.status') = 'recorded', 0))
);
--> statement-breakpoint
CREATE INDEX committee_meeting_committee
ON committee_meeting_revisions(json_extract(snapshot_json, '$.committee_id'));
--> statement-breakpoint
-- 最初の版は解散していない委員会を指し、委員会は変えず、取り消した記録には版を足さない。
CREATE TRIGGER committee_meeting_revision_append BEFORE INSERT ON committee_meeting_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM committee_meeting_revisions WHERE record_id = NEW.record_id), 0) + 1
  OR (NEW.revision = 1 AND NOT EXISTS (
    SELECT 1 FROM committee_revisions committee
    WHERE committee.record_id = json_extract(NEW.snapshot_json, '$.committee_id')
      AND json_extract(committee.snapshot_json, '$.status') = 'active'
      AND committee.revision = (SELECT max(revision) FROM committee_revisions latest WHERE latest.record_id = committee.record_id)
  ))
  OR EXISTS (
    SELECT 1 FROM committee_meeting_revisions previous
    WHERE previous.record_id = NEW.record_id AND previous.revision = NEW.revision - 1
      AND (json_extract(previous.snapshot_json, '$.status') = 'voided'
        OR json_extract(previous.snapshot_json, '$.committee_id') IS NOT json_extract(NEW.snapshot_json, '$.committee_id'))
  )
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER committee_meeting_no_update BEFORE UPDATE ON committee_meeting_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER committee_meeting_no_delete BEFORE DELETE ON committee_meeting_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TABLE accident_revisions (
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
  CHECK (coalesce(length(json_extract(snapshot_json, '$.employee_id')) = 36, 0)),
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
CREATE TABLE accident_report_revisions (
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
  CHECK (coalesce(json_extract(snapshot_json, '$.kind') IN ('without_delay', 'quarterly'), 0)),
  CHECK (coalesce(json_type(snapshot_json, '$.accident_ids') = 'array'
    AND json_array_length(snapshot_json, '$.accident_ids') BETWEEN 1 AND 500, 0)),
  CHECK (coalesce(json_extract(snapshot_json, '$.kind') = 'quarterly' OR json_array_length(snapshot_json, '$.accident_ids') = 1, 0)),
  CHECK (coalesce((json_extract(snapshot_json, '$.kind') = 'quarterly') = (json_type(snapshot_json, '$.quarter') = 'object'), 0)),
  CHECK (coalesce(date(json_extract(snapshot_json, '$.submitted_on')) IS json_extract(snapshot_json, '$.submitted_on'), 0)),
  CHECK (coalesce(typeof(json_extract(snapshot_json, '$.reference')) = 'text'
    AND length(json_extract(snapshot_json, '$.reference')) BETWEEN 1 AND 200, 0)),
  CHECK (coalesce(date(json_extract(snapshot_json, '$.recorded_on')) IS json_extract(snapshot_json, '$.recorded_on'), 0)),
  CHECK (coalesce(json_extract(snapshot_json, '$.status') IN ('recorded', 'voided'), 0)),
  CHECK (coalesce((revision = 1) = (json_type(snapshot_json, '$.reason') = 'null'), 0)),
  CHECK (coalesce(revision > 1 OR json_extract(snapshot_json, '$.status') = 'recorded', 0))
);
--> statement-breakpoint
-- 最初の版は取り消していない災害だけを指す。区分と指す災害は変えず、取り消した記録には版を足さない。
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
CREATE TRIGGER accident_report_no_update BEFORE UPDATE ON accident_report_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER accident_report_no_delete BEFORE DELETE ON accident_report_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;

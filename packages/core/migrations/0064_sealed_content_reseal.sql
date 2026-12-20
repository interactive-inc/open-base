-- 古い鍵で暗号化した行を今の鍵で暗号化し直し、古い鍵の識別子を一覧から外せるようにする。
--
-- 封筒を持つ表は更新を拒否してきた。暗号化し直すときだけ、封筒（`$.sealed`）を鍵の識別子が大きい封筒へ替える更新を
-- 許す。行の識別子、版、記録した人と時刻などの列と、封筒のほかの平文の項目は変えられず、鍵の識別子は必ず大きくなる。
-- 封筒の形はCHECKが確かめる。データベースは封筒を開けないので、新しい封筒の中身が古い封筒と同じことは、暗号化し直す
-- 操作が両方を開いて確かめる。暗号文は表、行の識別子、版に結び付くので、別の行の封筒を写しても開けない。
--
-- 暗号化し直したことは通報の監査と健康の閲覧の記録に、鍵の識別子と行の数だけで残す。そのために二つの表に操作の種類と
-- 列を足して作り直し、既存の行は引き継ぐ。
DROP TRIGGER whistleblowing_report_no_update;
--> statement-breakpoint
CREATE TRIGGER whistleblowing_report_no_update BEFORE UPDATE ON whistleblowing_reports
WHEN NOT coalesce(
    NEW.id IS OLD.id
    AND NEW.received_on IS OLD.received_on
    AND NEW.follow_up_code_sha256 IS OLD.follow_up_code_sha256
    AND json_extract(NEW.content_json, '$.sealed.kid') > json_extract(OLD.content_json, '$.sealed.kid')
    AND json_remove(NEW.content_json, '$.sealed') IS json_remove(OLD.content_json, '$.sealed')
    AND NOT EXISTS (SELECT 1 FROM json_each(NEW.content_json, '$.sealed') WHERE key NOT IN ('v', 'kid', 'iv', 'ct'))
  , 0)
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
DROP TRIGGER whistleblowing_reporter_message_no_update;
--> statement-breakpoint
CREATE TRIGGER whistleblowing_reporter_message_no_update BEFORE UPDATE ON whistleblowing_reporter_messages
WHEN NOT coalesce(
    NEW.report_id IS OLD.report_id
    AND NEW.sequence IS OLD.sequence
    AND NEW.received_on IS OLD.received_on
    AND json_extract(NEW.content_json, '$.sealed.kid') > json_extract(OLD.content_json, '$.sealed.kid')
    AND json_remove(NEW.content_json, '$.sealed') IS json_remove(OLD.content_json, '$.sealed')
    AND NOT EXISTS (SELECT 1 FROM json_each(NEW.content_json, '$.sealed') WHERE key NOT IN ('v', 'kid', 'iv', 'ct'))
  , 0)
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
DROP TRIGGER whistleblowing_report_revision_no_update;
--> statement-breakpoint
CREATE TRIGGER whistleblowing_report_revision_no_update BEFORE UPDATE ON whistleblowing_report_revisions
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
DROP TRIGGER whistleblowing_entry_no_update;
--> statement-breakpoint
CREATE TRIGGER whistleblowing_entry_no_update BEFORE UPDATE ON whistleblowing_entries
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
DROP TRIGGER whistleblowing_exclusion_no_update;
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
DROP TRIGGER health_record_no_update;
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
-- 通報の監査。運用する人（`operator`）が暗号化し直したこと（`resealed`）を、通報を指さず、記録の参照を持たず、鍵の識別子
-- と行の数だけで残せるようにする。
CREATE TABLE whistleblowing_access_events_next (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
  actor TEXT NOT NULL CHECK (actor IN ('reporter', 'handler', 'other', 'operator')),
  actor_account_id TEXT REFERENCES system_accounts(id) ON DELETE RESTRICT,
  request_id TEXT CHECK (request_id IS NULL OR length(request_id) BETWEEN 1 AND 100),
  occurred_at TEXT,
  occurred_on TEXT NOT NULL CHECK (date(occurred_on) IS occurred_on),
  action TEXT NOT NULL CHECK (action IN (
    'submitted', 'followed_up', 'message_added', 'listed', 'read', 'revised', 'entry_appended', 'audit_read',
    'excluded', 'exclusion_lifted', 'exclusions_listed', 'summary_read', 'resealed'
  )),
  outcome TEXT NOT NULL CHECK (outcome IN ('succeeded', 'denied')),
  report_id TEXT CHECK (report_id IS NULL OR length(report_id) BETWEEN 1 AND 100),
  records_json TEXT NOT NULL CHECK (
    json_valid(records_json) AND json_type(records_json) = 'array' AND json_array_length(records_json) <= 1000
  ),
  from_key_id INTEGER CHECK (from_key_id IS NULL OR from_key_id BETWEEN 1 AND 2147483647),
  to_key_id INTEGER CHECK (to_key_id IS NULL OR to_key_id BETWEEN 1 AND 2147483647),
  resealed_rows INTEGER CHECK (resealed_rows IS NULL OR resealed_rows > 0),
  CHECK ((actor = 'reporter') = (actor_account_id IS NULL)),
  CHECK ((actor = 'reporter') = (request_id IS NULL)),
  CHECK ((actor = 'reporter') = (occurred_at IS NULL)),
  CHECK (actor != 'reporter' OR (action IN ('submitted', 'followed_up', 'message_added') AND outcome = 'succeeded')),
  CHECK (actor = 'reporter' OR action NOT IN ('submitted', 'followed_up', 'message_added')),
  CHECK (actor != 'other' OR outcome = 'denied'),
  CHECK ((actor = 'operator') = (action = 'resealed')),
  CHECK (action != 'resealed' OR (outcome = 'succeeded' AND report_id IS NULL AND json_array_length(records_json) = 0)),
  CHECK ((action = 'resealed') = (from_key_id IS NOT NULL)),
  CHECK ((action = 'resealed') = (to_key_id IS NOT NULL)),
  CHECK ((action = 'resealed') = (resealed_rows IS NOT NULL)),
  CHECK (from_key_id IS NULL OR to_key_id > from_key_id)
);
--> statement-breakpoint
INSERT INTO whistleblowing_access_events_next (
  id, actor, actor_account_id, request_id, occurred_at, occurred_on, action, outcome, report_id, records_json
)
SELECT id, actor, actor_account_id, request_id, occurred_at, occurred_on, action, outcome, report_id, records_json
FROM whistleblowing_access_events;
--> statement-breakpoint
DROP TABLE whistleblowing_access_events;
--> statement-breakpoint
ALTER TABLE whistleblowing_access_events_next RENAME TO whistleblowing_access_events;
--> statement-breakpoint
CREATE INDEX whistleblowing_access_event_report ON whistleblowing_access_events(report_id);
--> statement-breakpoint
CREATE TRIGGER whistleblowing_access_event_records BEFORE INSERT ON whistleblowing_access_events
WHEN EXISTS (
  SELECT 1 FROM json_each(NEW.records_json) record
  WHERE json_type(record.value) != 'object'
    OR EXISTS (SELECT 1 FROM json_each(record.value) WHERE key NOT IN ('type', 'id', 'revision'))
)
BEGIN SELECT raise(ABORT, 'whistleblowing_access_event_records_invalid'); END;
--> statement-breakpoint
CREATE TRIGGER whistleblowing_access_event_no_update BEFORE UPDATE ON whistleblowing_access_events
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER whistleblowing_access_event_no_delete BEFORE DELETE ON whistleblowing_access_events
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
-- 健康の閲覧の記録。暗号化し直したこと（`resealed`）を、範囲、対象の従業員、記録の参照を持たず、鍵の識別子と行の数
-- だけで残せるようにする。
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
  subject_employee_id TEXT CHECK (subject_employee_id IS NULL OR length(subject_employee_id) = 36),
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
INSERT INTO health_access_events_next (
  id, actor_account_id, request_id, occurred_at, action, outcome, scope, subject_employee_id, records_json
)
SELECT id, actor_account_id, request_id, occurred_at, action, outcome, scope, subject_employee_id, records_json
FROM health_access_events;
--> statement-breakpoint
DROP TABLE health_access_events;
--> statement-breakpoint
ALTER TABLE health_access_events_next RENAME TO health_access_events;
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

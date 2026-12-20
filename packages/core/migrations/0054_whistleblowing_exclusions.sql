-- 通報と相談の窓口に、通報ごとに担当者を外す記録（利益相反の排除）を加える。通報の監査は、外したことと取り消した
-- こと、外した記録の読み取り、運用の実績の概要の集計の読み取りを残せるよう、操作の種類を足して作り直す。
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
  CHECK (typeof(json_extract(snapshot_json, '$.employee_id')) = 'text' AND length(json_extract(snapshot_json, '$.employee_id')) = 36),
  CHECK (json_extract(snapshot_json, '$.basis') IN ('self_declared', 'recorded')),
  CHECK ((revision = 1) = (json_extract(snapshot_json, '$.status') IS 'excluded')),
  CHECK (revision = 1 OR json_extract(snapshot_json, '$.status') IS 'lifted'),
  CHECK (typeof(json_extract(snapshot_json, '$.reason')) = 'text' AND length(json_extract(snapshot_json, '$.reason')) BETWEEN 1 AND 1000)
);
--> statement-breakpoint
CREATE INDEX whistleblowing_exclusion_report ON whistleblowing_exclusion_revisions(
  json_extract(snapshot_json, '$.report_id'), json_extract(snapshot_json, '$.employee_id')
);
--> statement-breakpoint
CREATE TRIGGER whistleblowing_exclusion_no_update BEFORE UPDATE ON whistleblowing_exclusion_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER whistleblowing_exclusion_no_delete BEFORE DELETE ON whistleblowing_exclusion_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
-- 最初の版は通報があることを確かめ、同じ通報で同じ従業員を外したまま取り消していない記録と並べない。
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
-- 取り消しは最初の版の次だけで、通報、従業員、根拠を変えない。本人が申し出た除外は取り消せない。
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
CREATE TABLE whistleblowing_access_events_next (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
  actor TEXT NOT NULL CHECK (actor IN ('reporter', 'handler', 'other')),
  actor_account_id TEXT REFERENCES system_accounts(id) ON DELETE RESTRICT,
  request_id TEXT CHECK (request_id IS NULL OR length(request_id) BETWEEN 1 AND 100),
  occurred_at TEXT,
  occurred_on TEXT NOT NULL CHECK (date(occurred_on) IS occurred_on),
  action TEXT NOT NULL CHECK (action IN (
    'submitted', 'followed_up', 'message_added', 'listed', 'read', 'revised', 'entry_appended', 'audit_read',
    'excluded', 'exclusion_lifted', 'exclusions_listed', 'summary_read'
  )),
  outcome TEXT NOT NULL CHECK (outcome IN ('succeeded', 'denied')),
  report_id TEXT CHECK (report_id IS NULL OR length(report_id) BETWEEN 1 AND 100),
  records_json TEXT NOT NULL CHECK (
    json_valid(records_json) AND json_type(records_json) = 'array' AND json_array_length(records_json) <= 1000
  ),
  CHECK ((actor = 'reporter') = (actor_account_id IS NULL)),
  CHECK ((actor = 'reporter') = (request_id IS NULL)),
  CHECK ((actor = 'reporter') = (occurred_at IS NULL)),
  CHECK (actor != 'reporter' OR (action IN ('submitted', 'followed_up', 'message_added') AND outcome = 'succeeded')),
  CHECK (actor = 'reporter' OR action NOT IN ('submitted', 'followed_up', 'message_added')),
  CHECK (actor != 'other' OR outcome = 'denied')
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

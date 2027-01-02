-- 会社の従業員IDに合わせ、規程の下書きを作成したアカウントのIDは変えない。
CREATE TABLE regulation_revisions_next (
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
      AND length(json_extract(snapshot_json, '$.renewal.owner_employee_id')) BETWEEN 1 AND 128 AND json_extract(snapshot_json, '$.renewal.owner_employee_id') NOT GLOB ('*[' || char(9,45,13,32,160,5760,8192,45,8202,8232,8233,8239,8287,12288,65279) || ']*')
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
CREATE TABLE regulation_events_next (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
  regulation_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('notified', 'filed', 'consulted', 'reminded', 'retracted')),
  occurred_on TEXT NOT NULL CHECK (occurred_on GLOB '[12][0-9][0-9][0-9]-[01][0-9]-[0-3][0-9]'),
  method TEXT CHECK (method IS NULL OR method IN ('posting', 'delivery', 'electronic')),
  note TEXT CHECK (note IS NULL OR length(note) BETWEEN 1 AND 1000),
  employee_id TEXT CHECK (employee_id IS NULL OR length(employee_id) BETWEEN 1 AND 128 AND employee_id NOT GLOB ('*[' || char(9,45,13,32,160,5760,8192,45,8202,8232,8233,8239,8287,12288,65279) || ']*')),
  retracts_id TEXT REFERENCES regulation_events_next(id) ON DELETE RESTRICT,
  actor_account_id TEXT NOT NULL REFERENCES system_accounts(id) ON DELETE RESTRICT,
  request_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) = 36),
  recorded_at TEXT NOT NULL,
  UNIQUE (actor_account_id, idempotency_key),
  UNIQUE (retracts_id),
  FOREIGN KEY (regulation_id, revision) REFERENCES regulation_revisions_next(record_id, revision),
  CHECK ((kind = 'notified') = (method IS NOT NULL)),
  CHECK ((kind = 'reminded') = (employee_id IS NOT NULL)),
  CHECK ((kind = 'retracted') = (retracts_id IS NOT NULL)),
  CHECK (kind != 'retracted' OR note IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE regulation_acknowledgments_next (
  regulation_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  employee_id TEXT NOT NULL CHECK (length(employee_id) BETWEEN 1 AND 128 AND employee_id NOT GLOB ('*[' || char(9,45,13,32,160,5760,8192,45,8202,8232,8233,8239,8287,12288,65279) || ']*')),
  actor_account_id TEXT NOT NULL REFERENCES system_accounts(id) ON DELETE RESTRICT,
  request_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) = 36),
  acknowledged_at TEXT NOT NULL,
  PRIMARY KEY (regulation_id, revision, employee_id),
  UNIQUE (actor_account_id, idempotency_key),
  FOREIGN KEY (regulation_id, revision) REFERENCES regulation_revisions_next(record_id, revision)
);
--> statement-breakpoint
-- 指定した周知だけが対象者を持つ。過去の周知は対象者が不明なので補わない。
ALTER TABLE regulation_events_next ADD COLUMN target_employee_ids_json TEXT
  CHECK (target_employee_ids_json IS NULL OR (
    kind = 'notified' AND json_valid(target_employee_ids_json)
    AND json_type(target_employee_ids_json) = 'array'
    AND json_array_length(target_employee_ids_json) BETWEEN 1 AND 1000
  ));
--> statement-breakpoint
ALTER TABLE regulation_events_next ADD COLUMN document_json TEXT
  CHECK (document_json IS NULL OR (
    kind IN ('filed', 'consulted') AND json_valid(document_json)
    AND json_type(document_json) = 'object'
    AND json_type(document_json, '$.attachment_id') IS 'text'
    AND json_type(document_json, '$.sha256') IS 'text'
    AND json_type(document_json, '$.file_name') IS 'text'
    AND json_type(document_json, '$.content_type') IS 'text'
    AND json_type(document_json, '$.byte_size') IS 'integer'
  ));
--> statement-breakpoint
INSERT INTO regulation_revisions_next SELECT * FROM regulation_revisions;
--> statement-breakpoint
-- 周知と取消の記録が同じ時刻のときは行番号順に読む。
INSERT INTO regulation_events_next (
  rowid, id, regulation_id, revision, kind, occurred_on, method, note, employee_id, retracts_id,
  actor_account_id, request_id, idempotency_key, recorded_at, target_employee_ids_json, document_json
) SELECT rowid,* FROM regulation_events;
--> statement-breakpoint
INSERT INTO regulation_acknowledgments_next SELECT * FROM regulation_acknowledgments;
--> statement-breakpoint
-- 取消も含め全行を新しい表へ写した後、旧表で自己参照している取消を先に外す。
DROP TRIGGER regulation_event_no_delete;
--> statement-breakpoint
DELETE FROM regulation_events WHERE retracts_id IS NOT NULL;
--> statement-breakpoint
DROP TABLE regulation_acknowledgments;
--> statement-breakpoint
DROP TABLE regulation_events;
--> statement-breakpoint
DROP TABLE regulation_revisions;
--> statement-breakpoint
ALTER TABLE regulation_revisions_next RENAME TO regulation_revisions;
--> statement-breakpoint
ALTER TABLE regulation_events_next RENAME TO regulation_events;
--> statement-breakpoint
ALTER TABLE regulation_acknowledgments_next RENAME TO regulation_acknowledgments;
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
CREATE TRIGGER regulation_notice_audience BEFORE INSERT ON regulation_events
WHEN NEW.target_employee_ids_json IS NOT NULL AND (
  SELECT count(DISTINCT value) FROM json_each(NEW.target_employee_ids_json)
  WHERE type = 'text' AND length(value) BETWEEN 1 AND 128
) <> json_array_length(NEW.target_employee_ids_json)
BEGIN SELECT raise(ABORT, 'regulation_event_rejected:audience'); END;

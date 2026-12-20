-- 通報と相談の窓口。受け付けた通報、通報者が足した情報、担当者の版と記録、担当者の指定と周知の版、通報の記録への
-- 読み書きの監査、確認の番号を誤った試行の件数を加える。通報者から来た行は、アカウント、主体、セッション、IPアドレス、
-- 要求の識別子、時刻の列を持たず、受け付けた日だけを持つ。
CREATE TABLE whistleblowing_reports (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
  received_on TEXT NOT NULL CHECK (date(received_on) IS received_on),
  follow_up_code_sha256 TEXT NOT NULL UNIQUE
    CHECK (length(follow_up_code_sha256) = 64 AND follow_up_code_sha256 NOT GLOB '*[^0-9a-f]*'),
  content_json TEXT NOT NULL CHECK (json_valid(content_json) AND json_type(content_json) = 'object'),
  CHECK (json_extract(content_json, '$.kind') IN (
    'public_interest', 'power_harassment', 'sexual_harassment', 'maternity_harassment',
    'customer_harassment', 'other'
  )),
  CHECK (
    (json_extract(content_json, '$.identity.type') = 'anonymous'
      AND json_type(content_json, '$.identity.name') IS NULL
      AND json_type(content_json, '$.identity.contact') IS NULL)
    OR (json_extract(content_json, '$.identity.type') = 'named'
      AND json_type(content_json, '$.identity.name') = 'text'
      AND json_type(content_json, '$.identity.contact') = 'text')
  ),
  CHECK (json_type(content_json, '$.relationship') = 'null' OR json_extract(content_json, '$.relationship') IN (
    'employee', 'former_employee', 'officer', 'freelancer', 'former_freelancer', 'other'
  )),
  CHECK (typeof(json_extract(content_json, '$.subject')) = 'text' AND length(json_extract(content_json, '$.subject')) BETWEEN 1 AND 200),
  CHECK (typeof(json_extract(content_json, '$.body')) = 'text' AND length(json_extract(content_json, '$.body')) BETWEEN 1 AND 10000),
  CHECK (json_type(content_json, '$.personnel_action_ids') = 'array' AND json_array_length(content_json, '$.personnel_action_ids') <= 10),
  CHECK (json_type(content_json, '$.sensitive_information_consent') IN ('true', 'false'))
);
--> statement-breakpoint
-- 決めた項目のほかに値を持たせない。通報者を指す値が後から紛れ込まないようにする。
CREATE TRIGGER whistleblowing_report_fields BEFORE INSERT ON whistleblowing_reports
WHEN EXISTS (
  SELECT 1 FROM json_each(NEW.content_json)
  WHERE key NOT IN ('kind', 'identity', 'relationship', 'subject', 'body', 'personnel_action_ids', 'sensitive_information_consent')
) OR EXISTS (
  SELECT 1 FROM json_each(NEW.content_json, '$.identity') WHERE key NOT IN ('type', 'name', 'contact')
)
BEGIN SELECT raise(ABORT, 'whistleblowing_report_fields_invalid'); END;
--> statement-breakpoint
CREATE TRIGGER whistleblowing_report_no_update BEFORE UPDATE ON whistleblowing_reports
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER whistleblowing_report_no_delete BEFORE DELETE ON whistleblowing_reports
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TABLE whistleblowing_request_keys (
  key_sha256 TEXT PRIMARY KEY NOT NULL CHECK (length(key_sha256) = 64 AND key_sha256 NOT GLOB '*[^0-9a-f]*'),
  report_id TEXT NOT NULL REFERENCES whistleblowing_reports(id) ON DELETE RESTRICT,
  target TEXT NOT NULL CHECK (target IN ('submission', 'message')),
  sequence INTEGER CHECK (sequence IS NULL OR sequence > 0),
  digest TEXT NOT NULL CHECK (length(digest) = 64 AND digest NOT GLOB '*[^0-9a-f]*'),
  sealed_code TEXT CHECK (sealed_code IS NULL OR length(sealed_code) BETWEEN 20 AND 200),
  expires_on TEXT NOT NULL CHECK (date(expires_on) IS expires_on),
  CHECK ((target = 'message') = (sequence IS NOT NULL)),
  CHECK ((target = 'submission') = (sealed_code IS NOT NULL))
);
--> statement-breakpoint
CREATE TRIGGER whistleblowing_request_key_no_update BEFORE UPDATE ON whistleblowing_request_keys
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TABLE whistleblowing_reporter_messages (
  report_id TEXT NOT NULL REFERENCES whistleblowing_reports(id) ON DELETE RESTRICT,
  sequence INTEGER NOT NULL CHECK (sequence > 0),
  received_on TEXT NOT NULL CHECK (date(received_on) IS received_on),
  content_json TEXT NOT NULL CHECK (json_valid(content_json) AND json_type(content_json) = 'object'),
  PRIMARY KEY (report_id, sequence),
  CHECK (json_type(content_json, '$.message') = 'null' OR (
    json_type(content_json, '$.message') = 'text' AND length(json_extract(content_json, '$.message')) BETWEEN 1 AND 5000
  )),
  CHECK (json_type(content_json, '$.personnel_action_ids') = 'array' AND json_array_length(content_json, '$.personnel_action_ids') <= 10),
  CHECK (json_type(content_json, '$.message') = 'text' OR json_array_length(content_json, '$.personnel_action_ids') > 0)
);
--> statement-breakpoint
CREATE TRIGGER whistleblowing_reporter_message_append BEFORE INSERT ON whistleblowing_reporter_messages
WHEN NEW.sequence != coalesce((SELECT max(sequence) FROM whistleblowing_reporter_messages WHERE report_id = NEW.report_id), 0) + 1
  OR EXISTS (SELECT 1 FROM json_each(NEW.content_json) WHERE key NOT IN ('message', 'personnel_action_ids'))
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER whistleblowing_reporter_message_no_update BEFORE UPDATE ON whistleblowing_reporter_messages
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER whistleblowing_reporter_message_no_delete BEFORE DELETE ON whistleblowing_reporter_messages
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TABLE whistleblowing_report_revisions (
  record_id TEXT NOT NULL REFERENCES whistleblowing_reports(id) ON DELETE RESTRICT,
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
  CHECK (json_extract(snapshot_json, '$.status') IN ('investigating', 'closed')),
  CHECK ((json_extract(snapshot_json, '$.status') = 'closed') = (json_extract(snapshot_json, '$.outcome') IN (
    'corrected', 'no_violation_found', 'not_investigated', 'other'
  ))),
  CHECK (json_extract(snapshot_json, '$.status') = 'closed' OR json_type(snapshot_json, '$.outcome') = 'null'),
  CHECK (typeof(json_extract(snapshot_json, '$.reason')) = 'text' AND length(json_extract(snapshot_json, '$.reason')) BETWEEN 1 AND 3000)
);
--> statement-breakpoint
CREATE TRIGGER whistleblowing_report_revision_append BEFORE INSERT ON whistleblowing_report_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM whistleblowing_report_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER whistleblowing_report_revision_changed BEFORE INSERT ON whistleblowing_report_revisions
WHEN json_extract(NEW.snapshot_json, '$.status') IS (
  SELECT json_extract(snapshot_json, '$.status') FROM whistleblowing_report_revisions
  WHERE record_id = NEW.record_id AND revision = NEW.revision - 1
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:whistleblowing_status_unchanged'); END;
--> statement-breakpoint
CREATE TRIGGER whistleblowing_report_revision_no_update BEFORE UPDATE ON whistleblowing_report_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER whistleblowing_report_revision_no_delete BEFORE DELETE ON whistleblowing_report_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TABLE whistleblowing_entries (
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
  CHECK (typeof(json_extract(snapshot_json, '$.report_id')) = 'text' AND length(json_extract(snapshot_json, '$.report_id')) = 36),
  CHECK (json_extract(snapshot_json, '$.kind') IN ('investigation', 'corrective_measure', 'reporter_notice')),
  CHECK (date(json_extract(snapshot_json, '$.occurred_on')) IS json_extract(snapshot_json, '$.occurred_on')),
  CHECK (typeof(json_extract(snapshot_json, '$.body')) = 'text' AND length(json_extract(snapshot_json, '$.body')) BETWEEN 1 AND 10000),
  CHECK (json_type(snapshot_json, '$.corrects_id') = 'null' OR length(json_extract(snapshot_json, '$.corrects_id')) = 36)
);
--> statement-breakpoint
CREATE INDEX whistleblowing_entry_report ON whistleblowing_entries(json_extract(snapshot_json, '$.report_id'));
--> statement-breakpoint
CREATE UNIQUE INDEX whistleblowing_entry_corrects ON whistleblowing_entries(json_extract(snapshot_json, '$.corrects_id'))
WHERE json_type(snapshot_json, '$.corrects_id') = 'text';
--> statement-breakpoint
CREATE TRIGGER whistleblowing_entry_report BEFORE INSERT ON whistleblowing_entries
WHEN NOT EXISTS (SELECT 1 FROM whistleblowing_reports WHERE id = json_extract(NEW.snapshot_json, '$.report_id'))
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:whistleblowing_report_not_found'); END;
--> statement-breakpoint
CREATE TRIGGER whistleblowing_entry_correction BEFORE INSERT ON whistleblowing_entries
WHEN json_type(NEW.snapshot_json, '$.corrects_id') IS 'text' AND NOT EXISTS (
  SELECT 1 FROM whistleblowing_entries corrected
  WHERE corrected.record_id = json_extract(NEW.snapshot_json, '$.corrects_id')
    AND corrected.record_id != NEW.record_id
    AND json_extract(corrected.snapshot_json, '$.report_id') IS json_extract(NEW.snapshot_json, '$.report_id')
    AND json_extract(corrected.snapshot_json, '$.kind') IS json_extract(NEW.snapshot_json, '$.kind')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:whistleblowing_correction_invalid'); END;
--> statement-breakpoint
CREATE TRIGGER whistleblowing_entry_no_update BEFORE UPDATE ON whistleblowing_entries
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER whistleblowing_entry_no_delete BEFORE DELETE ON whistleblowing_entries
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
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
  CHECK (typeof(json_extract(snapshot_json, '$.employee_id')) = 'text' AND length(json_extract(snapshot_json, '$.employee_id')) = 36),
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
-- 最初の版は案で、受諾した日を持たない。同じ従業員に終わっていない指定が二つ並ばない。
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
-- 従業員と受け持つ種類は変えず、受諾した日は一度決めたら変えない。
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
-- 変更の種類ごとに、前の状態と後の状態の組み合わせを限る。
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
CREATE TABLE whistleblowing_notice_revisions (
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
  CHECK (date(json_extract(snapshot_json, '$.informed_on')) IS json_extract(snapshot_json, '$.informed_on')),
  CHECK (json_extract(snapshot_json, '$.method') IN ('posting', 'email', 'meeting', 'training', 'regulation', 'other')),
  CHECK (typeof(json_extract(snapshot_json, '$.audience')) = 'text' AND length(json_extract(snapshot_json, '$.audience')) BETWEEN 1 AND 500),
  CHECK (typeof(json_extract(snapshot_json, '$.summary')) = 'text' AND length(json_extract(snapshot_json, '$.summary')) BETWEEN 1 AND 3000),
  CHECK (json_type(snapshot_json, '$.content') = 'null' OR json_extract(snapshot_json, '$.content.type') IN ('attachment', 'text_hash')),
  CHECK (json_extract(snapshot_json, '$.status') IN ('recorded', 'voided')),
  CHECK (revision = 1 OR json_type(snapshot_json, '$.reason') = 'text')
);
--> statement-breakpoint
CREATE TRIGGER whistleblowing_notice_revision_append BEFORE INSERT ON whistleblowing_notice_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM whistleblowing_notice_revisions WHERE record_id = NEW.record_id), 0) + 1
  OR (NEW.revision = 1 AND json_extract(NEW.snapshot_json, '$.status') IS NOT 'recorded')
  OR EXISTS (
    SELECT 1 FROM whistleblowing_notice_revisions previous
    WHERE previous.record_id = NEW.record_id AND previous.revision = NEW.revision - 1
      AND json_extract(previous.snapshot_json, '$.status') = 'voided'
  )
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER whistleblowing_notice_no_update BEFORE UPDATE ON whistleblowing_notice_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER whistleblowing_notice_no_delete BEFORE DELETE ON whistleblowing_notice_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
-- 通報の記録への読み書きと拒否の監査。Systemの監査とは別に持つ。識別子と版だけを持ち、中身は持たない。
-- 通報者の行はアカウント、要求の識別子、時刻を持たず、日だけを持つ。担当者でない人の試行は拒否としてだけ残る。
CREATE TABLE whistleblowing_access_events (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
  actor TEXT NOT NULL CHECK (actor IN ('reporter', 'handler', 'other')),
  actor_account_id TEXT REFERENCES system_accounts(id) ON DELETE RESTRICT,
  request_id TEXT CHECK (request_id IS NULL OR length(request_id) BETWEEN 1 AND 100),
  occurred_at TEXT,
  occurred_on TEXT NOT NULL CHECK (date(occurred_on) IS occurred_on),
  action TEXT NOT NULL CHECK (action IN (
    'submitted', 'followed_up', 'message_added', 'listed', 'read', 'revised', 'entry_appended', 'audit_read'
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
CREATE TABLE whistleblowing_follow_up_failures (
  id INTEGER PRIMARY KEY,
  failed_at INTEGER NOT NULL CHECK (failed_at >= 0)
);

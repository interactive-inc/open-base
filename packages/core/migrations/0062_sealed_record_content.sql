-- 通報の中身、通報者が足した情報、担当者の版の理由、担当者の記録の本文、除外の理由、健康の記録の理由、異常の所見の
-- 有無、医師の意見、就業上の措置を、行ごとにAES-GCMで暗号化した封筒（`sealed`）として持つ。平文で残すのは識別子、日付、
-- 状態、種類など、問い合わせ、制約、triggerが使う項目だけ。封筒は表、行の識別子、版に結び付き、別の行へ移すと開けない。
-- 封筒の中の項目の長さと形はtriggerでは確かめられないので、domainとzodのschemaが確かめる。
--
-- 互換を持たない変更。暗号化していない行を残さないため、対象の表を消して作り直し、既存の行は引き継がない。
-- 配備した環境はまだ無い。通報の監査（`whistleblowing_access_events`）は消せない表なので残し、作り直した表の行を
-- 指していた監査の行はそのまま残る。
DROP TABLE whistleblowing_exclusion_revisions;
--> statement-breakpoint
DROP TABLE whistleblowing_entries;
--> statement-breakpoint
DROP TABLE whistleblowing_report_revisions;
--> statement-breakpoint
DROP TABLE whistleblowing_reporter_messages;
--> statement-breakpoint
DROP TABLE whistleblowing_request_keys;
--> statement-breakpoint
DROP TABLE whistleblowing_reports;
--> statement-breakpoint
DROP TABLE health_record_revisions;
--> statement-breakpoint
-- 受け付けた通報。平文は種類と名乗りの区分だけで、種類は受け持つ種類での絞り込みと集計に、名乗りの区分は担当者の一覧に使う。
CREATE TABLE whistleblowing_reports (
  id TEXT PRIMARY KEY NOT NULL CHECK (length(id) = 36),
  received_on TEXT NOT NULL CHECK (date(received_on) IS received_on),
  follow_up_code_sha256 TEXT NOT NULL UNIQUE
    CHECK (length(follow_up_code_sha256) = 64 AND follow_up_code_sha256 NOT GLOB '*[^0-9a-f]*'),
  content_json TEXT NOT NULL CHECK (json_valid(content_json) AND json_type(content_json) = 'object'),
  CHECK (coalesce(json_extract(content_json, '$.kind') IN (
    'public_interest', 'power_harassment', 'sexual_harassment', 'maternity_harassment',
    'customer_harassment', 'other'
  ), 0)),
  CHECK (coalesce(json_extract(content_json, '$.identity_type') IN ('anonymous', 'named'), 0)),
  CHECK (coalesce(json_type(content_json, '$.sealed') = 'object'
    AND json_extract(content_json, '$.sealed.v') IS 1
    AND json_type(content_json, '$.sealed.kid') = 'integer'
    AND json_extract(content_json, '$.sealed.kid') BETWEEN 1 AND 2147483647
    AND json_type(content_json, '$.sealed.iv') = 'text' AND length(json_extract(content_json, '$.sealed.iv')) = 16
    AND json_type(content_json, '$.sealed.ct') = 'text' AND length(json_extract(content_json, '$.sealed.ct')) >= 24, 0))
);
--> statement-breakpoint
-- 決めた項目のほかに値を持たせない。通報者を指す値や平文の中身が後から紛れ込まないようにする。
CREATE TRIGGER whistleblowing_report_fields BEFORE INSERT ON whistleblowing_reports
WHEN EXISTS (
  SELECT 1 FROM json_each(NEW.content_json) WHERE key NOT IN ('kind', 'identity_type', 'sealed')
) OR EXISTS (
  SELECT 1 FROM json_each(NEW.content_json, '$.sealed') WHERE key NOT IN ('v', 'kid', 'iv', 'ct')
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
-- 通報者が足した情報。中身はすべて封筒に入れ、平文の項目を持たない。
CREATE TABLE whistleblowing_reporter_messages (
  report_id TEXT NOT NULL REFERENCES whistleblowing_reports(id) ON DELETE RESTRICT,
  sequence INTEGER NOT NULL CHECK (sequence > 0),
  received_on TEXT NOT NULL CHECK (date(received_on) IS received_on),
  content_json TEXT NOT NULL CHECK (json_valid(content_json) AND json_type(content_json) = 'object'),
  PRIMARY KEY (report_id, sequence),
  CHECK (coalesce(json_type(content_json, '$.sealed') = 'object'
    AND json_extract(content_json, '$.sealed.v') IS 1
    AND json_type(content_json, '$.sealed.kid') = 'integer'
    AND json_extract(content_json, '$.sealed.kid') BETWEEN 1 AND 2147483647
    AND json_type(content_json, '$.sealed.iv') = 'text' AND length(json_extract(content_json, '$.sealed.iv')) = 16
    AND json_type(content_json, '$.sealed.ct') = 'text' AND length(json_extract(content_json, '$.sealed.ct')) >= 24, 0))
);
--> statement-breakpoint
CREATE TRIGGER whistleblowing_reporter_message_append BEFORE INSERT ON whistleblowing_reporter_messages
WHEN NEW.sequence != coalesce((SELECT max(sequence) FROM whistleblowing_reporter_messages WHERE report_id = NEW.report_id), 0) + 1
  OR EXISTS (SELECT 1 FROM json_each(NEW.content_json) WHERE key NOT IN ('sealed'))
  OR EXISTS (SELECT 1 FROM json_each(NEW.content_json, '$.sealed') WHERE key NOT IN ('v', 'kid', 'iv', 'ct'))
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER whistleblowing_reporter_message_no_update BEFORE UPDATE ON whistleblowing_reporter_messages
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER whistleblowing_reporter_message_no_delete BEFORE DELETE ON whistleblowing_reporter_messages
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
-- 担当者が足す通報の版。状態と終えた事情は平文で、状態の変化と集計に使う。理由は封筒に入れる。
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
  CHECK (coalesce(json_type(snapshot_json, '$.sealed') = 'object'
    AND json_extract(snapshot_json, '$.sealed.v') IS 1
    AND json_type(snapshot_json, '$.sealed.kid') = 'integer'
    AND json_extract(snapshot_json, '$.sealed.kid') BETWEEN 1 AND 2147483647
    AND json_type(snapshot_json, '$.sealed.iv') = 'text' AND length(json_extract(snapshot_json, '$.sealed.iv')) = 16
    AND json_type(snapshot_json, '$.sealed.ct') = 'text' AND length(json_extract(snapshot_json, '$.sealed.ct')) >= 24, 0))
);
--> statement-breakpoint
CREATE TRIGGER whistleblowing_report_revision_fields BEFORE INSERT ON whistleblowing_report_revisions
WHEN EXISTS (
  SELECT 1 FROM json_each(NEW.snapshot_json) WHERE key NOT IN ('id', 'expected_revision', 'status', 'outcome', 'sealed')
) OR EXISTS (
  SELECT 1 FROM json_each(NEW.snapshot_json, '$.sealed') WHERE key NOT IN ('v', 'kid', 'iv', 'ct')
)
BEGIN SELECT raise(ABORT, 'whistleblowing_plaintext_rejected'); END;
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
-- 担当者の記録。通報、種類、日、訂正する記録は平文で、通報者への通知の選び出し、訂正の結び付け、集計に使う。本文は封筒に入れる。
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
  CHECK (json_type(snapshot_json, '$.corrects_id') = 'null' OR length(json_extract(snapshot_json, '$.corrects_id')) = 36),
  CHECK (coalesce(json_type(snapshot_json, '$.sealed') = 'object'
    AND json_extract(snapshot_json, '$.sealed.v') IS 1
    AND json_type(snapshot_json, '$.sealed.kid') = 'integer'
    AND json_extract(snapshot_json, '$.sealed.kid') BETWEEN 1 AND 2147483647
    AND json_type(snapshot_json, '$.sealed.iv') = 'text' AND length(json_extract(snapshot_json, '$.sealed.iv')) = 16
    AND json_type(snapshot_json, '$.sealed.ct') = 'text' AND length(json_extract(snapshot_json, '$.sealed.ct')) >= 24, 0))
);
--> statement-breakpoint
CREATE INDEX whistleblowing_entry_report ON whistleblowing_entries(json_extract(snapshot_json, '$.report_id'));
--> statement-breakpoint
CREATE UNIQUE INDEX whistleblowing_entry_corrects ON whistleblowing_entries(json_extract(snapshot_json, '$.corrects_id'))
WHERE json_type(snapshot_json, '$.corrects_id') = 'text';
--> statement-breakpoint
CREATE TRIGGER whistleblowing_entry_fields BEFORE INSERT ON whistleblowing_entries
WHEN EXISTS (
  SELECT 1 FROM json_each(NEW.snapshot_json)
  WHERE key NOT IN ('id', 'expected_revision', 'report_id', 'kind', 'occurred_on', 'corrects_id', 'sealed')
) OR EXISTS (
  SELECT 1 FROM json_each(NEW.snapshot_json, '$.sealed') WHERE key NOT IN ('v', 'kid', 'iv', 'ct')
)
BEGIN SELECT raise(ABORT, 'whistleblowing_plaintext_rejected'); END;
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
-- 通報ごとに担当者を外す記録の版。通報、従業員、根拠、状態は平文で、外された通報を除く問い合わせに使う。理由は封筒に入れる。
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
  CHECK (coalesce(json_type(snapshot_json, '$.sealed') = 'object'
    AND json_extract(snapshot_json, '$.sealed.v') IS 1
    AND json_type(snapshot_json, '$.sealed.kid') = 'integer'
    AND json_extract(snapshot_json, '$.sealed.kid') BETWEEN 1 AND 2147483647
    AND json_type(snapshot_json, '$.sealed.iv') = 'text' AND length(json_extract(snapshot_json, '$.sealed.iv')) = 16
    AND json_type(snapshot_json, '$.sealed.ct') = 'text' AND length(json_extract(snapshot_json, '$.sealed.ct')) >= 24, 0))
);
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
-- 健康の記録の版。種類、従業員、日付、状態、原本の識別子とハッシュ、健康診断の種類、面接指導の根拠と労働時間の状況の参照、
-- 実施の記録の項目、同意の記録は平文で、一覧、版の固定、同意と実施の記録の確かめ、保存の期間に使う。理由、異常の所見の
-- 有無、医師の意見、就業上の措置は封筒に入れ、意見の無い措置と二つ目からの版の理由はdomainが確かめる。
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
CREATE INDEX health_record_employee ON health_record_revisions(
  json_extract(snapshot_json, '$.employee_id'), json_extract(snapshot_json, '$.type')
);
--> statement-breakpoint
-- 平文で残す項目のほかに値を持たせない。理由、異常の所見の有無、意見、措置が平文で紛れ込まないようにする。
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

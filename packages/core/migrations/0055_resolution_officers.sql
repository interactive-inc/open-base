-- 株主総会と取締役会の出席者、議事録の署名者、決議の省略の対象者と監査役を、Companyの役職の任期（office-assignment）から
-- 役員等の任期（officer）に移す。出席者と対象者は任期の識別子を指し、固定した版は任期の版、区分、社外の旨、人物、兼ねる
-- 従業員を持つ。会計参与も任期で出席できる。再任の日に前の任期と後の任期が並んでも、同じ人物を二度固定させない。
--
-- 役職の任期を指していた記録は、役員等の任期に対応させる手がかりが無いので書き換えない。会議とその決議、議事録、署名、
-- 閲覧の請求、決議の省略の提案とその意思表示を、まとめて resolution_legacy_revisions に元の列のまま移す。移した記録は
-- 追記だけの表に残し、更新と削除を拒む。株主だけが出席した会議と株主の提案は、そのまま残す。
--> statement-breakpoint
CREATE TABLE resolution_legacy_revisions (
  source_table TEXT NOT NULL CHECK (source_table IN (
    'resolution_meeting_revisions', 'resolution_item_revisions', 'resolution_minutes_revisions',
    'resolution_minutes_signatures', 'resolution_written_revisions', 'resolution_written_consents',
    'resolution_inspection_revisions'
  )),
  record_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  actor_account_id TEXT NOT NULL REFERENCES system_accounts(id) ON DELETE RESTRICT,
  request_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  snapshot_json TEXT NOT NULL CHECK (json_valid(snapshot_json)),
  -- 移す前の行の順。署名は同じ出席者の後の記録が前の記録に代わるので、順を残す。
  source_rowid INTEGER NOT NULL,
  PRIMARY KEY (source_table, record_id, revision)
);
--> statement-breakpoint
CREATE TRIGGER resolution_legacy_no_update BEFORE UPDATE ON resolution_legacy_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER resolution_legacy_no_delete BEFORE DELETE ON resolution_legacy_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
-- どれかの版の出席者が役職の任期を指す会議。
INSERT INTO resolution_legacy_revisions
SELECT 'resolution_meeting_revisions', record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json, rowid
FROM resolution_meeting_revisions
WHERE record_id IN (
  SELECT meeting.record_id FROM resolution_meeting_revisions meeting, json_each(meeting.snapshot_json, '$.attendees') attendee
  WHERE json_type(attendee.value, '$.office_assignment_id') IS NOT NULL
);
--> statement-breakpoint
INSERT INTO resolution_legacy_revisions
SELECT 'resolution_item_revisions', record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json, rowid
FROM resolution_item_revisions
WHERE json_extract(snapshot_json, '$.meeting_id') IN (
  SELECT record_id FROM resolution_legacy_revisions WHERE source_table = 'resolution_meeting_revisions'
);
--> statement-breakpoint
INSERT INTO resolution_legacy_revisions
SELECT 'resolution_minutes_revisions', record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json, rowid
FROM resolution_minutes_revisions
WHERE record_id IN (
  SELECT record_id FROM resolution_legacy_revisions WHERE source_table = 'resolution_meeting_revisions'
);
--> statement-breakpoint
INSERT INTO resolution_legacy_revisions
SELECT 'resolution_minutes_signatures', record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json, rowid
FROM resolution_minutes_signatures
WHERE json_extract(snapshot_json, '$.meeting_id') IN (
  SELECT record_id FROM resolution_legacy_revisions WHERE source_table = 'resolution_meeting_revisions'
);
--> statement-breakpoint
-- どれかの版の提案した人、対象者、監査役が役職の任期を指す提案。
INSERT INTO resolution_legacy_revisions
SELECT 'resolution_written_revisions', record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json, rowid
FROM resolution_written_revisions
WHERE record_id IN (
  SELECT proposal.record_id FROM resolution_written_revisions proposal
  WHERE json_type(proposal.snapshot_json, '$.proposer.office_assignment_id') IS NOT NULL
    OR EXISTS (
      SELECT 1 FROM json_each(proposal.snapshot_json, '$.targets') target
      WHERE json_type(target.value, '$.office_assignment_id') IS NOT NULL
    )
    OR EXISTS (
      SELECT 1 FROM json_each(proposal.snapshot_json, '$.auditors') auditor
      WHERE json_type(auditor.value, '$.office_assignment_id') IS NOT NULL
    )
);
--> statement-breakpoint
INSERT INTO resolution_legacy_revisions
SELECT 'resolution_written_consents', record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json, rowid
FROM resolution_written_consents
WHERE json_extract(snapshot_json, '$.written_resolution_id') IN (
  SELECT record_id FROM resolution_legacy_revisions WHERE source_table = 'resolution_written_revisions'
);
--> statement-breakpoint
-- 移した議事録か提案を対象にする閲覧と謄写の請求。
INSERT INTO resolution_legacy_revisions
SELECT 'resolution_inspection_revisions', record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json, rowid
FROM resolution_inspection_revisions
WHERE json_extract(snapshot_json, '$.target.meeting_id') IN (
  SELECT record_id FROM resolution_legacy_revisions WHERE source_table = 'resolution_meeting_revisions'
) OR json_extract(snapshot_json, '$.target.written_resolution_id') IN (
  SELECT record_id FROM resolution_legacy_revisions WHERE source_table = 'resolution_written_revisions'
);
--> statement-breakpoint
-- 移した行だけを元の表から消す。消す間だけ削除を拒むtriggerを外し、直後に戻す。
DROP TRIGGER resolution_meeting_revision_no_delete;
--> statement-breakpoint
DROP TRIGGER resolution_item_revision_no_delete;
--> statement-breakpoint
DROP TRIGGER resolution_minutes_revision_no_delete;
--> statement-breakpoint
DROP TRIGGER resolution_signature_no_delete;
--> statement-breakpoint
DROP TRIGGER resolution_written_revision_no_delete;
--> statement-breakpoint
DROP TRIGGER resolution_consent_no_delete;
--> statement-breakpoint
DROP TRIGGER resolution_inspection_revision_no_delete;
--> statement-breakpoint
DELETE FROM resolution_inspection_revisions WHERE EXISTS (
  SELECT 1 FROM resolution_legacy_revisions moved
  WHERE moved.source_table = 'resolution_inspection_revisions'
    AND moved.record_id = resolution_inspection_revisions.record_id
    AND moved.revision = resolution_inspection_revisions.revision
);
--> statement-breakpoint
DELETE FROM resolution_written_consents WHERE EXISTS (
  SELECT 1 FROM resolution_legacy_revisions moved
  WHERE moved.source_table = 'resolution_written_consents'
    AND moved.record_id = resolution_written_consents.record_id
    AND moved.revision = resolution_written_consents.revision
);
--> statement-breakpoint
DELETE FROM resolution_written_revisions WHERE EXISTS (
  SELECT 1 FROM resolution_legacy_revisions moved
  WHERE moved.source_table = 'resolution_written_revisions'
    AND moved.record_id = resolution_written_revisions.record_id
    AND moved.revision = resolution_written_revisions.revision
);
--> statement-breakpoint
DELETE FROM resolution_minutes_signatures WHERE EXISTS (
  SELECT 1 FROM resolution_legacy_revisions moved
  WHERE moved.source_table = 'resolution_minutes_signatures'
    AND moved.record_id = resolution_minutes_signatures.record_id
    AND moved.revision = resolution_minutes_signatures.revision
);
--> statement-breakpoint
DELETE FROM resolution_minutes_revisions WHERE EXISTS (
  SELECT 1 FROM resolution_legacy_revisions moved
  WHERE moved.source_table = 'resolution_minutes_revisions'
    AND moved.record_id = resolution_minutes_revisions.record_id
    AND moved.revision = resolution_minutes_revisions.revision
);
--> statement-breakpoint
DELETE FROM resolution_item_revisions WHERE EXISTS (
  SELECT 1 FROM resolution_legacy_revisions moved
  WHERE moved.source_table = 'resolution_item_revisions'
    AND moved.record_id = resolution_item_revisions.record_id
    AND moved.revision = resolution_item_revisions.revision
);
--> statement-breakpoint
DELETE FROM resolution_meeting_revisions WHERE EXISTS (
  SELECT 1 FROM resolution_legacy_revisions moved
  WHERE moved.source_table = 'resolution_meeting_revisions'
    AND moved.record_id = resolution_meeting_revisions.record_id
    AND moved.revision = resolution_meeting_revisions.revision
);
--> statement-breakpoint
CREATE TRIGGER resolution_meeting_revision_no_delete BEFORE DELETE ON resolution_meeting_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER resolution_item_revision_no_delete BEFORE DELETE ON resolution_item_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER resolution_minutes_revision_no_delete BEFORE DELETE ON resolution_minutes_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER resolution_signature_no_delete BEFORE DELETE ON resolution_minutes_signatures
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER resolution_written_revision_no_delete BEFORE DELETE ON resolution_written_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER resolution_consent_no_delete BEFORE DELETE ON resolution_written_consents
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER resolution_inspection_revision_no_delete BEFORE DELETE ON resolution_inspection_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
-- 取締役、監査役、会計参与の出席者ごとに役員等の任期の版を、株主の出席者ごとに名簿の記載の版を一つずつ固定する。任期の
-- 区分は出席者の区分と同じにし、社外の旨と人物か法人かを持たせる。同じ人物は一人として一度だけ固定する。
DROP TRIGGER resolution_meeting_frozen;
--> statement-breakpoint
CREATE TRIGGER resolution_meeting_frozen BEFORE INSERT ON resolution_meeting_revisions
WHEN json_array_length(NEW.snapshot_json, '$.frozen.officers') != (
  SELECT count(*) FROM json_each(NEW.snapshot_json, '$.attendees')
  WHERE json_extract(value, '$.kind') IN ('director', 'auditor', 'accounting_advisor')
) OR json_array_length(NEW.snapshot_json, '$.frozen.shareholders') != (
  SELECT count(*) FROM json_each(NEW.snapshot_json, '$.attendees') WHERE json_extract(value, '$.kind') = 'shareholder'
) OR EXISTS (
  SELECT 1 FROM json_each(NEW.snapshot_json, '$.attendees') attendee
  WHERE json_extract(attendee.value, '$.kind') IN ('director', 'auditor', 'accounting_advisor') AND NOT EXISTS (
    SELECT 1 FROM json_each(NEW.snapshot_json, '$.frozen.officers') officer
    WHERE json_extract(officer.value, '$.attendee_id') = json_extract(attendee.value, '$.id')
      AND json_extract(officer.value, '$.officer_id') = json_extract(attendee.value, '$.officer_id')
      AND json_extract(officer.value, '$.kind') = json_extract(attendee.value, '$.kind')
      AND json_type(officer.value, '$.officer_revision') = 'integer'
      AND json_type(officer.value, '$.outside') IN ('true', 'false')
      AND (json_extract(officer.value, '$.holder_type') = 'person') = (json_type(officer.value, '$.person_id') = 'text')
  )
) OR EXISTS (
  SELECT 1 FROM json_each(NEW.snapshot_json, '$.attendees') attendee
  WHERE json_extract(attendee.value, '$.kind') = 'shareholder' AND NOT EXISTS (
    SELECT 1 FROM json_each(NEW.snapshot_json, '$.frozen.shareholders') holder
    WHERE json_extract(holder.value, '$.attendee_id') = json_extract(attendee.value, '$.id')
      AND json_extract(holder.value, '$.shareholder_id') = json_extract(attendee.value, '$.shareholder_id')
      AND json_type(holder.value, '$.shareholder_revision') = 'integer'
  )
) OR EXISTS (
  SELECT 1 FROM json_each(NEW.snapshot_json, '$.frozen.officers') one, json_each(NEW.snapshot_json, '$.frozen.officers') other
  WHERE one.key < other.key
    AND json_type(one.value, '$.person_id') = 'text'
    AND json_extract(one.value, '$.person_id') = json_extract(other.value, '$.person_id')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:resolution_meeting_frozen_invalid'); END;
--> statement-breakpoint
-- 提案した人、対象者、監査役の数だけ版を固定し、取締役の対象者と提案した人は取締役の任期、監査役は監査役の任期を指す。
-- 対象者と監査役の中では同じ人物を一度だけ固定し、提案した人は対象者を兼ねてよい。
DROP TRIGGER resolution_written_frozen;
--> statement-breakpoint
CREATE TRIGGER resolution_written_frozen BEFORE INSERT ON resolution_written_revisions
WHEN json_array_length(NEW.snapshot_json, '$.frozen.officers') != (
  SELECT count(*) FROM json_each(NEW.snapshot_json, '$.targets') WHERE json_extract(value, '$.kind') = 'director'
) + json_array_length(NEW.snapshot_json, '$.auditors') + (json_extract(NEW.snapshot_json, '$.proposer.kind') = 'director')
OR json_array_length(NEW.snapshot_json, '$.frozen.shareholders') != (
  SELECT count(*) FROM json_each(NEW.snapshot_json, '$.targets') WHERE json_extract(value, '$.kind') = 'shareholder'
) + (json_extract(NEW.snapshot_json, '$.proposer.kind') = 'shareholder')
OR EXISTS (
  SELECT 1 FROM json_each(NEW.snapshot_json, '$.frozen.officers')
  WHERE json_type(value, '$.officer_revision') IS NOT 'integer'
    OR json_type(value, '$.outside') NOT IN ('true', 'false')
    OR json_extract(value, '$.kind') NOT IN ('director', 'auditor')
) OR EXISTS (
  SELECT 1 FROM json_each(NEW.snapshot_json, '$.targets') target
  WHERE json_extract(target.value, '$.kind') = 'director' AND NOT EXISTS (
    SELECT 1 FROM json_each(NEW.snapshot_json, '$.frozen.officers') officer
    WHERE json_extract(officer.value, '$.attendee_id') = json_extract(target.value, '$.id')
      AND json_extract(officer.value, '$.officer_id') = json_extract(target.value, '$.officer_id')
      AND json_extract(officer.value, '$.kind') = 'director'
  )
) OR EXISTS (
  SELECT 1 FROM json_each(NEW.snapshot_json, '$.auditors') auditor
  WHERE NOT EXISTS (
    SELECT 1 FROM json_each(NEW.snapshot_json, '$.frozen.officers') officer
    WHERE json_extract(officer.value, '$.attendee_id') = json_extract(auditor.value, '$.id')
      AND json_extract(officer.value, '$.officer_id') = json_extract(auditor.value, '$.officer_id')
      AND json_extract(officer.value, '$.kind') = 'auditor'
  )
) OR (json_extract(NEW.snapshot_json, '$.proposer.kind') = 'director' AND NOT EXISTS (
  SELECT 1 FROM json_each(NEW.snapshot_json, '$.frozen.officers') officer
  WHERE json_extract(officer.value, '$.attendee_id') = '00000000-0000-4000-8000-000000000000'
    AND json_extract(officer.value, '$.officer_id') = json_extract(NEW.snapshot_json, '$.proposer.officer_id')
    AND json_extract(officer.value, '$.kind') = 'director'
)) OR EXISTS (
  SELECT 1 FROM json_each(NEW.snapshot_json, '$.frozen.shareholders')
  WHERE json_type(value, '$.shareholder_revision') IS NOT 'integer'
) OR EXISTS (
  SELECT 1 FROM json_each(NEW.snapshot_json, '$.frozen.officers') one, json_each(NEW.snapshot_json, '$.frozen.officers') other
  WHERE one.key < other.key
    AND json_extract(one.value, '$.attendee_id') != '00000000-0000-4000-8000-000000000000'
    AND json_extract(other.value, '$.attendee_id') != '00000000-0000-4000-8000-000000000000'
    AND json_type(one.value, '$.person_id') = 'text'
    AND json_extract(one.value, '$.person_id') = json_extract(other.value, '$.person_id')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:resolution_written_frozen_invalid'); END;

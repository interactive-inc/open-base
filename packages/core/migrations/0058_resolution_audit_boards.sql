-- 会議体に監査役会（audit_board）を加える（会社法390条、393条、394条）。監査役会の出席者として任期を指すのは監査役だけで、
-- 取締役、会計参与、株主は出席者にしない。報告のために出席した取締役、会計参与、会計監査人は、台帳の外の出席者として名前と
-- 立場だけを残す（施行規則109条3項4号）。議事録は出席した監査役の全員の検証の済んだ署名がそろうまで確定しない（393条2項、
-- 3項）。会議体のCHECKを変えるため、会議の版の表を作り直す。表を指すtriggerは外してから作り直し、元の定義のまま戻す。
--> statement-breakpoint
DROP TRIGGER resolution_item_meeting;
--> statement-breakpoint
DROP TRIGGER resolution_minutes_meeting;
--> statement-breakpoint
DROP TRIGGER resolution_minutes_results;
--> statement-breakpoint
DROP TRIGGER resolution_minutes_signed;
--> statement-breakpoint
DROP TRIGGER resolution_signature_target;
--> statement-breakpoint
DROP TRIGGER resolution_meeting_revision_append;
--> statement-breakpoint
DROP TRIGGER resolution_meeting_revision_no_update;
--> statement-breakpoint
DROP TRIGGER resolution_meeting_revision_no_delete;
--> statement-breakpoint
DROP TRIGGER resolution_meeting_fixed;
--> statement-breakpoint
DROP TRIGGER resolution_meeting_frozen;
--> statement-breakpoint
CREATE TABLE resolution_meeting_revisions_next (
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
  CHECK (json_extract(snapshot_json, '$.body') IN ('shareholders', 'board', 'audit_board')),
  CHECK (typeof(json_extract(snapshot_json, '$.title')) = 'text' AND length(json_extract(snapshot_json, '$.title')) BETWEEN 1 AND 200),
  CHECK (typeof(json_extract(snapshot_json, '$.held_on')) = 'text' AND length(json_extract(snapshot_json, '$.held_on')) = 10),
  CHECK (typeof(json_extract(snapshot_json, '$.opened_at')) = 'text' AND length(json_extract(snapshot_json, '$.opened_at')) = 5),
  CHECK (json_type(snapshot_json, '$.place') = 'text' OR json_type(snapshot_json, '$.online_method') = 'text'),
  CHECK (json_type(snapshot_json, '$.attendees') = 'array' AND json_array_length(snapshot_json, '$.attendees') <= 200),
  CHECK (json_type(snapshot_json, '$.agenda') = 'array' AND json_array_length(snapshot_json, '$.agenda') BETWEEN 1 AND 100),
  CHECK (json_type(snapshot_json, '$.frozen.officers') = 'array' AND json_type(snapshot_json, '$.frozen.shareholders') = 'array'),
  CHECK (json_extract(snapshot_json, '$.status') IN ('scheduled', 'held', 'cancelled')),
  CHECK (typeof(json_extract(snapshot_json, '$.reason')) = 'text' AND length(json_extract(snapshot_json, '$.reason')) BETWEEN 1 AND 1000)
);
--> statement-breakpoint
INSERT INTO resolution_meeting_revisions_next (
  record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json
)
SELECT record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json
FROM resolution_meeting_revisions ORDER BY rowid;
--> statement-breakpoint
DROP TABLE resolution_meeting_revisions;
--> statement-breakpoint
ALTER TABLE resolution_meeting_revisions_next RENAME TO resolution_meeting_revisions;
--> statement-breakpoint
CREATE TRIGGER resolution_meeting_revision_append BEFORE INSERT ON resolution_meeting_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM resolution_meeting_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER resolution_meeting_revision_no_update BEFORE UPDATE ON resolution_meeting_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER resolution_meeting_revision_no_delete BEFORE DELETE ON resolution_meeting_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER resolution_meeting_fixed BEFORE INSERT ON resolution_meeting_revisions
WHEN NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM resolution_meeting_revisions previous
  WHERE previous.record_id = NEW.record_id AND previous.revision = NEW.revision - 1
    AND json_extract(previous.snapshot_json, '$.body') IS json_extract(NEW.snapshot_json, '$.body')
    AND json_extract(previous.snapshot_json, '$.status') != 'cancelled'
    AND (json_extract(previous.snapshot_json, '$.status') != 'held' OR json_extract(NEW.snapshot_json, '$.status') = 'held')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:resolution_meeting_fixed'); END;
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
-- 監査役会の出席者は、監査役の任期を指す出席者か、台帳の外の出席者だけにする。
CREATE TRIGGER resolution_meeting_audit_board BEFORE INSERT ON resolution_meeting_revisions
WHEN json_extract(NEW.snapshot_json, '$.body') = 'audit_board' AND EXISTS (
  SELECT 1 FROM json_each(NEW.snapshot_json, '$.attendees')
  WHERE json_extract(value, '$.kind') NOT IN ('auditor', 'other')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:resolution_audit_board_attendee_invalid'); END;
--> statement-breakpoint
CREATE TRIGGER resolution_item_meeting BEFORE INSERT ON resolution_item_revisions
WHEN NOT EXISTS (
  SELECT 1 FROM resolution_meeting_revisions meeting, json_each(meeting.snapshot_json, '$.agenda') item
  WHERE meeting.record_id = json_extract(NEW.snapshot_json, '$.meeting_id')
    AND meeting.revision = json_extract(NEW.snapshot_json, '$.meeting_revision')
    AND meeting.revision = (SELECT max(revision) FROM resolution_meeting_revisions WHERE record_id = meeting.record_id)
    AND json_extract(meeting.snapshot_json, '$.status') = 'held'
    AND json_extract(item.value, '$.id') = NEW.record_id
    AND (json_extract(item.value, '$.kind') = 'report') = (json_extract(NEW.snapshot_json, '$.result') = 'reported')
) OR (NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM resolution_item_revisions previous
  WHERE previous.record_id = NEW.record_id AND previous.revision = NEW.revision - 1
    AND json_extract(previous.snapshot_json, '$.meeting_id') IS json_extract(NEW.snapshot_json, '$.meeting_id')
))
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:resolution_agenda_item_not_found'); END;
--> statement-breakpoint
CREATE TRIGGER resolution_minutes_meeting BEFORE INSERT ON resolution_minutes_revisions
WHEN NOT EXISTS (
  SELECT 1 FROM resolution_meeting_revisions meeting
  WHERE meeting.record_id = NEW.record_id
    AND meeting.revision = json_extract(NEW.snapshot_json, '$.meeting_revision')
    AND meeting.revision = (SELECT max(revision) FROM resolution_meeting_revisions WHERE record_id = NEW.record_id)
    AND json_extract(meeting.snapshot_json, '$.status') = 'held'
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:resolution_minutes_meeting_changed'); END;
--> statement-breakpoint
CREATE TRIGGER resolution_minutes_results BEFORE INSERT ON resolution_minutes_revisions
WHEN json_extract(NEW.snapshot_json, '$.status') = 'confirmed' AND EXISTS (
  SELECT 1 FROM resolution_meeting_revisions meeting, json_each(meeting.snapshot_json, '$.agenda') item
  WHERE meeting.record_id = NEW.record_id
    AND meeting.revision = json_extract(NEW.snapshot_json, '$.meeting_revision')
    AND NOT EXISTS (
      SELECT 1 FROM json_each(NEW.snapshot_json, '$.resolution_revisions') frozen
      WHERE json_extract(frozen.value, '$.agenda_item_id') = json_extract(item.value, '$.id')
        AND json_extract(frozen.value, '$.revision') = (
          SELECT max(revision) FROM resolution_item_revisions WHERE record_id = json_extract(item.value, '$.id')
        )
    )
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:resolution_minutes_results_missing'); END;
--> statement-breakpoint
-- 取締役会は出席した取締役と監査役の全員、監査役会は出席した監査役の全員について、確定する下書きの版に検証の済んだ最新の
-- 署名の記録を求める（会社法369条3項、393条2項）。監査役会の出席者に取締役はいないので、同じ条件で監査役だけを数える。
CREATE TRIGGER resolution_minutes_signed BEFORE INSERT ON resolution_minutes_revisions
WHEN json_extract(NEW.snapshot_json, '$.status') = 'confirmed' AND EXISTS (
  SELECT 1 FROM resolution_meeting_revisions meeting, json_each(meeting.snapshot_json, '$.attendees') attendee
  WHERE meeting.record_id = NEW.record_id
    AND meeting.revision = json_extract(NEW.snapshot_json, '$.meeting_revision')
    AND json_extract(meeting.snapshot_json, '$.body') IN ('board', 'audit_board')
    AND json_extract(attendee.value, '$.kind') IN ('director', 'auditor')
    AND coalesce((
      SELECT json_extract(signature.snapshot_json, '$.verification.outcome') FROM resolution_minutes_signatures signature
      WHERE json_extract(signature.snapshot_json, '$.meeting_id') = NEW.record_id
        AND json_extract(signature.snapshot_json, '$.minutes_revision') = NEW.revision - 1
        AND json_extract(signature.snapshot_json, '$.attendee_id') = json_extract(attendee.value, '$.id')
      ORDER BY signature.rowid DESC LIMIT 1
    ), '') IS NOT 'verified'
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:resolution_minutes_signatures_missing'); END;
--> statement-breakpoint
CREATE TRIGGER resolution_signature_target BEFORE INSERT ON resolution_minutes_signatures
WHEN NOT EXISTS (
  SELECT 1 FROM resolution_minutes_revisions minutes, resolution_meeting_revisions meeting, json_each(meeting.snapshot_json, '$.attendees') attendee
  WHERE minutes.record_id = json_extract(NEW.snapshot_json, '$.meeting_id')
    AND minutes.revision = json_extract(NEW.snapshot_json, '$.minutes_revision')
    AND minutes.revision = (SELECT max(revision) FROM resolution_minutes_revisions WHERE record_id = minutes.record_id)
    AND json_extract(minutes.snapshot_json, '$.status') = 'draft'
    AND meeting.record_id = minutes.record_id
    AND meeting.revision = json_extract(minutes.snapshot_json, '$.meeting_revision')
    AND json_extract(attendee.value, '$.id') = json_extract(NEW.snapshot_json, '$.attendee_id')
    AND json_extract(attendee.value, '$.kind') IN ('director', 'auditor')
    AND (json_extract(minutes.snapshot_json, '$.form') = 'electronic') = (json_extract(NEW.snapshot_json, '$.method') = 'electronic_signature')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:resolution_signature_target_invalid'); END;

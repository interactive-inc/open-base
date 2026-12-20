-- 株主総会と取締役会を加える。会議の版、議題ごとの決議の版、議事録の版と署名、決議の省略に関する定款の定めの版、
-- 決議の省略の提案の版と意思表示、閲覧と謄写の請求の版を持つ。どれも追記だけで、更新と削除を拒む。確定した議事録は
-- 変えず、取締役会の議事録は出席した取締役と監査役の全員の検証の済んだ署名がそろうまで確定しない。決議の省略は対象者の
-- 全員の同意がそろうまで決議にせず、取締役会の決議の省略には定款の定めを求める。
--> statement-breakpoint
CREATE TABLE resolution_meeting_revisions (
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
  CHECK (json_extract(snapshot_json, '$.body') IN ('shareholders', 'board')),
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
CREATE TABLE resolution_item_revisions (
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
  CHECK (json_extract(snapshot_json, '$.agenda_item_id') IS record_id),
  CHECK (length(json_extract(snapshot_json, '$.meeting_id')) = 36),
  CHECK (json_type(snapshot_json, '$.meeting_revision') = 'integer'),
  CHECK (json_extract(snapshot_json, '$.result') IN ('adopted', 'rejected', 'withdrawn', 'reported')),
  CHECK (json_type(snapshot_json, '$.votes') = 'null' OR (json_extract(snapshot_json, '$.result') IN ('adopted', 'rejected') AND json_type(snapshot_json, '$.votes.for') = 'integer' AND json_type(snapshot_json, '$.votes.against') = 'integer' AND json_type(snapshot_json, '$.votes.abstained') = 'integer')),
  CHECK (json_type(snapshot_json, '$.special_interest_attendee_ids') = 'array'),
  CHECK (json_type(snapshot_json, '$.summary') = 'null' OR (json_type(snapshot_json, '$.summary') = 'text' AND length(json_extract(snapshot_json, '$.summary')) BETWEEN 1 AND 5000)),
  CHECK (typeof(json_extract(snapshot_json, '$.reason')) = 'text' AND length(json_extract(snapshot_json, '$.reason')) BETWEEN 1 AND 1000)
);
--> statement-breakpoint
CREATE TABLE resolution_minutes_revisions (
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
  CHECK (json_extract(snapshot_json, '$.meeting_id') IS record_id),
  CHECK (json_extract(snapshot_json, '$.status') IN ('draft', 'confirmed')),
  CHECK (json_extract(snapshot_json, '$.form') IN ('paper', 'electronic')),
  CHECK (typeof(json_extract(snapshot_json, '$.proceedings')) = 'text' AND length(json_extract(snapshot_json, '$.proceedings')) BETWEEN 1 AND 20000),
  CHECK (json_type(snapshot_json, '$.statements') = 'null' OR (json_type(snapshot_json, '$.statements') = 'text' AND length(json_extract(snapshot_json, '$.statements')) BETWEEN 1 AND 20000)),
  CHECK (json_type(snapshot_json, '$.notes') = 'null' OR (json_type(snapshot_json, '$.notes') = 'text' AND length(json_extract(snapshot_json, '$.notes')) BETWEEN 1 AND 5000)),
  CHECK (json_type(snapshot_json, '$.original') = 'null' OR (length(json_extract(snapshot_json, '$.original.attachment_id')) = 36 AND length(json_extract(snapshot_json, '$.original.sha256')) = 64)),
  CHECK (json_type(snapshot_json, '$.meeting_revision') = 'integer'),
  CHECK (json_type(snapshot_json, '$.resolution_revisions') = 'array'),
  -- 最初の版は訂正を持たない下書き。訂正の版とその後の下書きだけが、訂正する確定の版と理由を持つ。
  CHECK (revision > 1 OR (json_extract(snapshot_json, '$.status') = 'draft' AND json_type(snapshot_json, '$.corrects_revision') = 'null')),
  CHECK ((json_type(snapshot_json, '$.corrects_revision') = 'null') = (json_type(snapshot_json, '$.correction_reason') = 'null')),
  CHECK (json_type(snapshot_json, '$.corrects_revision') = 'null' OR (json_type(snapshot_json, '$.corrects_revision') = 'integer' AND json_extract(snapshot_json, '$.corrects_revision') < revision))
);
--> statement-breakpoint
CREATE TABLE resolution_minutes_signatures (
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
  CHECK (json_extract(snapshot_json, '$.expected_revision') IS revision - 1),
  CHECK (length(json_extract(snapshot_json, '$.meeting_id')) = 36),
  CHECK (json_type(snapshot_json, '$.minutes_revision') = 'integer'),
  CHECK (length(json_extract(snapshot_json, '$.attendee_id')) = 36),
  CHECK (json_extract(snapshot_json, '$.method') IN ('signature', 'name_and_seal', 'electronic_signature')),
  CHECK (length(json_extract(snapshot_json, '$.verification.attachment_id')) = 36 AND length(json_extract(snapshot_json, '$.verification.sha256')) = 64),
  CHECK (json_extract(snapshot_json, '$.verification.outcome') IN ('verified', 'failed')),
  CHECK (typeof(json_extract(snapshot_json, '$.verification.verifier')) = 'text' AND length(json_extract(snapshot_json, '$.verification.verifier')) BETWEEN 1 AND 200),
  CHECK (typeof(json_extract(snapshot_json, '$.verification.verified_at')) = 'text')
);
--> statement-breakpoint
CREATE TABLE resolution_article_revisions (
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
  CHECK (record_id = '00000000-0000-4000-8000-000000000370'),
  CHECK (json_type(snapshot_json, '$.board_written_resolution') IN ('true', 'false')),
  CHECK (typeof(json_extract(snapshot_json, '$.effective_on')) = 'text' AND length(json_extract(snapshot_json, '$.effective_on')) = 10),
  CHECK (typeof(json_extract(snapshot_json, '$.article_reference')) = 'text' AND length(json_extract(snapshot_json, '$.article_reference')) BETWEEN 1 AND 300),
  CHECK (json_type(snapshot_json, '$.document') = 'null' OR (length(json_extract(snapshot_json, '$.document.attachment_id')) = 36 AND length(json_extract(snapshot_json, '$.document.sha256')) = 64)),
  CHECK (typeof(json_extract(snapshot_json, '$.reason')) = 'text' AND length(json_extract(snapshot_json, '$.reason')) BETWEEN 1 AND 1000)
);
--> statement-breakpoint
CREATE TABLE resolution_written_revisions (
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
  CHECK (json_extract(snapshot_json, '$.body') IN ('shareholders', 'board')),
  CHECK (typeof(json_extract(snapshot_json, '$.proposed_on')) = 'text' AND length(json_extract(snapshot_json, '$.proposed_on')) = 10),
  CHECK (typeof(json_extract(snapshot_json, '$.subject')) = 'text' AND length(json_extract(snapshot_json, '$.subject')) BETWEEN 1 AND 300),
  CHECK (typeof(json_extract(snapshot_json, '$.content')) = 'text' AND length(json_extract(snapshot_json, '$.content')) BETWEEN 1 AND 20000),
  CHECK (json_type(snapshot_json, '$.targets') = 'array' AND json_array_length(snapshot_json, '$.targets') BETWEEN 1 AND 1000),
  CHECK (json_type(snapshot_json, '$.auditors') = 'array'),
  CHECK (json_type(snapshot_json, '$.frozen.officers') = 'array' AND json_type(snapshot_json, '$.frozen.shareholders') = 'array'),
  CHECK (json_extract(snapshot_json, '$.status') IN ('proposed', 'withdrawn')),
  -- 取締役会の提案だけが、提案した日に有効な定款の定めの版を持つ。
  CHECK ((json_extract(snapshot_json, '$.body') = 'board') = (json_type(snapshot_json, '$.articles_revision') = 'integer')),
  CHECK (typeof(json_extract(snapshot_json, '$.reason')) = 'text' AND length(json_extract(snapshot_json, '$.reason')) BETWEEN 1 AND 1000)
);
--> statement-breakpoint
CREATE TABLE resolution_written_consents (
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
  CHECK (json_extract(snapshot_json, '$.expected_revision') IS revision - 1),
  CHECK (length(json_extract(snapshot_json, '$.written_resolution_id')) = 36),
  CHECK (json_type(snapshot_json, '$.proposal_revision') = 'integer'),
  CHECK (length(json_extract(snapshot_json, '$.target_id')) = 36),
  CHECK (json_extract(snapshot_json, '$.kind') IN ('consent', 'objection')),
  CHECK (typeof(json_extract(snapshot_json, '$.declared_at')) = 'text'),
  CHECK (json_extract(snapshot_json, '$.form') IN ('paper', 'electronic')),
  CHECK (json_type(snapshot_json, '$.document') = 'null' OR (length(json_extract(snapshot_json, '$.document.attachment_id')) = 36 AND length(json_extract(snapshot_json, '$.document.sha256')) = 64))
);
--> statement-breakpoint
CREATE TABLE resolution_inspection_revisions (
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
  CHECK ((json_extract(snapshot_json, '$.target.type') = 'minutes' AND length(json_extract(snapshot_json, '$.target.meeting_id')) = 36) OR (json_extract(snapshot_json, '$.target.type') = 'written_resolution' AND length(json_extract(snapshot_json, '$.target.written_resolution_id')) = 36)),
  CHECK (json_extract(snapshot_json, '$.requester.type') IN ('shareholder', 'creditor', 'parent_company_member', 'other')),
  CHECK (typeof(json_extract(snapshot_json, '$.requester.name')) = 'text' AND length(json_extract(snapshot_json, '$.requester.name')) BETWEEN 1 AND 300),
  CHECK (json_type(snapshot_json, '$.kinds') = 'array' AND json_array_length(snapshot_json, '$.kinds') BETWEEN 1 AND 2),
  CHECK (typeof(json_extract(snapshot_json, '$.stated_reason')) = 'text' AND length(json_extract(snapshot_json, '$.stated_reason')) BETWEEN 1 AND 3000),
  CHECK (typeof(json_extract(snapshot_json, '$.received_on')) = 'text' AND length(json_extract(snapshot_json, '$.received_on')) = 10),
  CHECK (json_type(snapshot_json, '$.court_permission') = 'null' OR (json_type(snapshot_json, '$.court_permission') = 'text' AND length(json_extract(snapshot_json, '$.court_permission')) BETWEEN 1 AND 500)),
  CHECK (json_extract(snapshot_json, '$.status') IN ('received', 'complied', 'refused')),
  -- 応じたか拒んだ版だけが対応した日を持ち、拒んだ版だけが理由を持つ。
  CHECK ((json_extract(snapshot_json, '$.status') = 'received') IS (json_type(snapshot_json, '$.responded_on') IS 'null')),
  CHECK (json_type(snapshot_json, '$.responded_on') = 'null' OR json_extract(snapshot_json, '$.responded_on') >= json_extract(snapshot_json, '$.received_on')),
  CHECK ((json_extract(snapshot_json, '$.status') = 'refused') IS (json_type(snapshot_json, '$.refusal_reason') = 'text'))
);
--> statement-breakpoint
CREATE INDEX resolution_item_meeting ON resolution_item_revisions(json_extract(snapshot_json, '$.meeting_id'));
--> statement-breakpoint
CREATE INDEX resolution_signature_meeting ON resolution_minutes_signatures(json_extract(snapshot_json, '$.meeting_id'));
--> statement-breakpoint
CREATE INDEX resolution_consent_written ON resolution_written_consents(json_extract(snapshot_json, '$.written_resolution_id'));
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
-- 会議体は最初の版から変えず、取りやめた会議には版を足さず、開催した会議を予定や取りやめに戻さない。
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
-- 取締役と監査役の出席者ごとにCompanyの任期の版を、株主の出席者ごとに名簿の記載の版を一つずつ固定する。
CREATE TRIGGER resolution_meeting_frozen BEFORE INSERT ON resolution_meeting_revisions
WHEN json_array_length(NEW.snapshot_json, '$.frozen.officers') != (
  SELECT count(*) FROM json_each(NEW.snapshot_json, '$.attendees') WHERE json_extract(value, '$.kind') IN ('director', 'auditor')
) OR json_array_length(NEW.snapshot_json, '$.frozen.shareholders') != (
  SELECT count(*) FROM json_each(NEW.snapshot_json, '$.attendees') WHERE json_extract(value, '$.kind') = 'shareholder'
) OR EXISTS (
  SELECT 1 FROM json_each(NEW.snapshot_json, '$.attendees') attendee
  WHERE json_extract(attendee.value, '$.kind') IN ('director', 'auditor') AND NOT EXISTS (
    SELECT 1 FROM json_each(NEW.snapshot_json, '$.frozen.officers') officer
    WHERE json_extract(officer.value, '$.attendee_id') = json_extract(attendee.value, '$.id')
      AND json_extract(officer.value, '$.office_assignment_id') = json_extract(attendee.value, '$.office_assignment_id')
      AND json_type(officer.value, '$.office_assignment_revision') = 'integer'
  )
) OR EXISTS (
  SELECT 1 FROM json_each(NEW.snapshot_json, '$.attendees') attendee
  WHERE json_extract(attendee.value, '$.kind') = 'shareholder' AND NOT EXISTS (
    SELECT 1 FROM json_each(NEW.snapshot_json, '$.frozen.shareholders') holder
    WHERE json_extract(holder.value, '$.attendee_id') = json_extract(attendee.value, '$.id')
      AND json_extract(holder.value, '$.shareholder_id') = json_extract(attendee.value, '$.shareholder_id')
      AND json_type(holder.value, '$.shareholder_revision') = 'integer'
  )
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:resolution_meeting_frozen_invalid'); END;
--> statement-breakpoint
CREATE TRIGGER resolution_item_revision_append BEFORE INSERT ON resolution_item_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM resolution_item_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER resolution_item_revision_no_update BEFORE UPDATE ON resolution_item_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER resolution_item_revision_no_delete BEFORE DELETE ON resolution_item_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
-- 決議は開催した会議の最新の版にある議題に記録し、議案には報告以外を、報告の事項には報告を記録する。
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
-- 議事録の最新の版が確定している間は決議の版を足さない。
CREATE TRIGGER resolution_item_minutes_open BEFORE INSERT ON resolution_item_revisions
WHEN (
  SELECT json_extract(snapshot_json, '$.status') FROM resolution_minutes_revisions
  WHERE record_id = json_extract(NEW.snapshot_json, '$.meeting_id') ORDER BY revision DESC LIMIT 1
) IS 'confirmed'
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:resolution_minutes_confirmed'); END;
--> statement-breakpoint
CREATE TRIGGER resolution_minutes_revision_append BEFORE INSERT ON resolution_minutes_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM resolution_minutes_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER resolution_minutes_revision_no_update BEFORE UPDATE ON resolution_minutes_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER resolution_minutes_revision_no_delete BEFORE DELETE ON resolution_minutes_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
-- 議事録は開催した会議の最新の版を指す。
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
-- 確定した版の後は、その版を訂正する理由を付けた下書きだけを足す。下書きの後は訂正の理由を変えず、確定の版は下書きと同じ内容にする。
CREATE TRIGGER resolution_minutes_order BEFORE INSERT ON resolution_minutes_revisions
WHEN NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM resolution_minutes_revisions previous
  WHERE previous.record_id = NEW.record_id AND previous.revision = NEW.revision - 1
    AND CASE json_extract(previous.snapshot_json, '$.status')
      WHEN 'confirmed' THEN json_extract(NEW.snapshot_json, '$.status') = 'draft'
        AND json_extract(NEW.snapshot_json, '$.corrects_revision') IS previous.revision
      ELSE json_extract(NEW.snapshot_json, '$.corrects_revision') IS json_extract(previous.snapshot_json, '$.corrects_revision')
        AND json_extract(NEW.snapshot_json, '$.correction_reason') IS json_extract(previous.snapshot_json, '$.correction_reason')
        AND (json_extract(NEW.snapshot_json, '$.status') = 'draft' OR (json_extract(NEW.snapshot_json, '$.form') IS json_extract(previous.snapshot_json, '$.form') AND json_extract(NEW.snapshot_json, '$.proceedings') IS json_extract(previous.snapshot_json, '$.proceedings') AND json_extract(NEW.snapshot_json, '$.statements') IS json_extract(previous.snapshot_json, '$.statements') AND json_extract(NEW.snapshot_json, '$.author_attendee_id') IS json_extract(previous.snapshot_json, '$.author_attendee_id') AND json_extract(NEW.snapshot_json, '$.notes') IS json_extract(previous.snapshot_json, '$.notes') AND json_extract(NEW.snapshot_json, '$.original') IS json_extract(previous.snapshot_json, '$.original') AND json_extract(NEW.snapshot_json, '$.meeting_revision') IS json_extract(previous.snapshot_json, '$.meeting_revision') AND json_extract(NEW.snapshot_json, '$.resolution_revisions') IS json_extract(previous.snapshot_json, '$.resolution_revisions')))
    END
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:resolution_minutes_correction_invalid'); END;
--> statement-breakpoint
-- 確定の版は、会議の版のすべての議題について、最新の決議の版を固定する。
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
-- 取締役会の議事録は、出席した取締役と監査役の全員について、確定する下書きの版への最後の署名の記録が検証の済んだものになるまで確定しない。
CREATE TRIGGER resolution_minutes_signed BEFORE INSERT ON resolution_minutes_revisions
WHEN json_extract(NEW.snapshot_json, '$.status') = 'confirmed' AND EXISTS (
  SELECT 1 FROM resolution_meeting_revisions meeting, json_each(meeting.snapshot_json, '$.attendees') attendee
  WHERE meeting.record_id = NEW.record_id
    AND meeting.revision = json_extract(NEW.snapshot_json, '$.meeting_revision')
    AND json_extract(meeting.snapshot_json, '$.body') = 'board'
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
CREATE TRIGGER resolution_signature_no_update BEFORE UPDATE ON resolution_minutes_signatures
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER resolution_signature_no_delete BEFORE DELETE ON resolution_minutes_signatures
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
-- 署名は議事録の最新の下書きの版に、その版が指す会議に出席した取締役か監査役が、議事録の形に合う方法で残す。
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
--> statement-breakpoint
CREATE TRIGGER resolution_article_revision_append BEFORE INSERT ON resolution_article_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM resolution_article_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER resolution_article_revision_no_update BEFORE UPDATE ON resolution_article_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER resolution_article_revision_no_delete BEFORE DELETE ON resolution_article_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
-- 有効日は前の版より前にしない。
CREATE TRIGGER resolution_article_effective_order BEFORE INSERT ON resolution_article_revisions
WHEN json_extract(NEW.snapshot_json, '$.effective_on') < coalesce((
  SELECT json_extract(snapshot_json, '$.effective_on') FROM resolution_article_revisions
  WHERE record_id = NEW.record_id ORDER BY revision DESC LIMIT 1
), '')
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:resolution_articles_effective_backward'); END;
--> statement-breakpoint
CREATE TRIGGER resolution_written_revision_append BEFORE INSERT ON resolution_written_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM resolution_written_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER resolution_written_revision_no_update BEFORE UPDATE ON resolution_written_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER resolution_written_revision_no_delete BEFORE DELETE ON resolution_written_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
-- 会議体は最初の版から変えず、取り下げた提案と決議になった提案には版を足さない。意思表示が記録された提案は、内容を変えずに取り下げるだけにする。
CREATE TRIGGER resolution_written_fixed BEFORE INSERT ON resolution_written_revisions
WHEN NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM resolution_written_revisions previous
  WHERE previous.record_id = NEW.record_id AND previous.revision = NEW.revision - 1
    AND json_extract(previous.snapshot_json, '$.body') IS json_extract(NEW.snapshot_json, '$.body')
    AND json_extract(previous.snapshot_json, '$.status') = 'proposed'
    AND (
      NOT EXISTS (
        SELECT 1 FROM resolution_written_consents consent
        WHERE json_extract(consent.snapshot_json, '$.written_resolution_id') = NEW.record_id
      ) OR (
        json_extract(NEW.snapshot_json, '$.status') = 'withdrawn'
        AND json_extract(previous.snapshot_json, '$.proposed_on') IS json_extract(NEW.snapshot_json, '$.proposed_on') AND json_extract(previous.snapshot_json, '$.proposer') IS json_extract(NEW.snapshot_json, '$.proposer') AND json_extract(previous.snapshot_json, '$.subject') IS json_extract(NEW.snapshot_json, '$.subject') AND json_extract(previous.snapshot_json, '$.content') IS json_extract(NEW.snapshot_json, '$.content') AND json_extract(previous.snapshot_json, '$.targets') IS json_extract(NEW.snapshot_json, '$.targets') AND json_extract(previous.snapshot_json, '$.auditors') IS json_extract(NEW.snapshot_json, '$.auditors')
        AND (
          EXISTS (
            SELECT 1 FROM resolution_written_consents consent
            WHERE json_extract(consent.snapshot_json, '$.written_resolution_id') = NEW.record_id
              AND json_extract(consent.snapshot_json, '$.kind') = 'objection'
          ) OR (
            SELECT count(*) FROM resolution_written_consents consent
            WHERE json_extract(consent.snapshot_json, '$.written_resolution_id') = NEW.record_id
              AND json_extract(consent.snapshot_json, '$.kind') = 'consent'
          ) < json_array_length(previous.snapshot_json, '$.targets')
        )
      )
    )
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:resolution_written_declared'); END;
--> statement-breakpoint
-- 取締役会の提案は、提案した日に有効な定款の定めの版が取締役会の決議の省略を定めていることを求める。
CREATE TRIGGER resolution_written_articles BEFORE INSERT ON resolution_written_revisions
WHEN json_extract(NEW.snapshot_json, '$.body') = 'board' AND NOT EXISTS (
  SELECT 1 FROM resolution_article_revisions articles
  WHERE articles.revision = json_extract(NEW.snapshot_json, '$.articles_revision')
    AND json_extract(articles.snapshot_json, '$.board_written_resolution') = 1
    AND json_extract(articles.snapshot_json, '$.effective_on') <= json_extract(NEW.snapshot_json, '$.proposed_on')
    AND NOT EXISTS (
      SELECT 1 FROM resolution_article_revisions later
      WHERE later.revision > articles.revision
        AND json_extract(later.snapshot_json, '$.effective_on') <= json_extract(NEW.snapshot_json, '$.proposed_on')
    )
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:resolution_articles_not_provided'); END;
--> statement-breakpoint
-- 提案した人、対象者、監査役の数だけ版を固定する。
CREATE TRIGGER resolution_written_frozen BEFORE INSERT ON resolution_written_revisions
WHEN json_array_length(NEW.snapshot_json, '$.frozen.officers') != (
  SELECT count(*) FROM json_each(NEW.snapshot_json, '$.targets') WHERE json_extract(value, '$.kind') = 'director'
) + json_array_length(NEW.snapshot_json, '$.auditors') + (json_extract(NEW.snapshot_json, '$.proposer.kind') = 'director')
OR json_array_length(NEW.snapshot_json, '$.frozen.shareholders') != (
  SELECT count(*) FROM json_each(NEW.snapshot_json, '$.targets') WHERE json_extract(value, '$.kind') = 'shareholder'
) + (json_extract(NEW.snapshot_json, '$.proposer.kind') = 'shareholder')
OR EXISTS (
  SELECT 1 FROM json_each(NEW.snapshot_json, '$.frozen.officers')
  WHERE json_type(value, '$.office_assignment_revision') IS NOT 'integer'
) OR EXISTS (
  SELECT 1 FROM json_each(NEW.snapshot_json, '$.frozen.shareholders')
  WHERE json_type(value, '$.shareholder_revision') IS NOT 'integer'
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:resolution_written_frozen_invalid'); END;
--> statement-breakpoint
CREATE TRIGGER resolution_consent_no_update BEFORE UPDATE ON resolution_written_consents
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER resolution_consent_no_delete BEFORE DELETE ON resolution_written_consents
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
-- 意思表示は提案中の提案の最新の版に、同意は対象者が、異議は監査役が残す。
CREATE TRIGGER resolution_consent_target BEFORE INSERT ON resolution_written_consents
WHEN NOT EXISTS (
  SELECT 1 FROM resolution_written_revisions proposal
  WHERE proposal.record_id = json_extract(NEW.snapshot_json, '$.written_resolution_id')
    AND proposal.revision = json_extract(NEW.snapshot_json, '$.proposal_revision')
    AND proposal.revision = (SELECT max(revision) FROM resolution_written_revisions WHERE record_id = proposal.record_id)
    AND json_extract(proposal.snapshot_json, '$.status') = 'proposed'
    AND EXISTS (
      SELECT 1 FROM json_each(
        proposal.snapshot_json,
        CASE json_extract(NEW.snapshot_json, '$.kind') WHEN 'consent' THEN '$.targets' ELSE '$.auditors' END
      ) target
      WHERE json_extract(target.value, '$.id') = json_extract(NEW.snapshot_json, '$.target_id')
    )
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:resolution_written_target_invalid'); END;
--> statement-breakpoint
-- 一人に一つだけ記録し、異議が述べられた提案と、全員の同意がそろった提案には足さない。
CREATE TRIGGER resolution_consent_once BEFORE INSERT ON resolution_written_consents
WHEN EXISTS (
  SELECT 1 FROM resolution_written_consents recorded
  WHERE json_extract(recorded.snapshot_json, '$.written_resolution_id') = json_extract(NEW.snapshot_json, '$.written_resolution_id')
    AND (
      json_extract(recorded.snapshot_json, '$.target_id') = json_extract(NEW.snapshot_json, '$.target_id')
      OR json_extract(recorded.snapshot_json, '$.kind') = 'objection'
    )
) OR (
  SELECT count(*) FROM resolution_written_consents recorded
  WHERE json_extract(recorded.snapshot_json, '$.written_resolution_id') = json_extract(NEW.snapshot_json, '$.written_resolution_id')
    AND json_extract(recorded.snapshot_json, '$.kind') = 'consent'
) >= (
  SELECT json_array_length(snapshot_json, '$.targets') FROM resolution_written_revisions
  WHERE record_id = json_extract(NEW.snapshot_json, '$.written_resolution_id') ORDER BY revision DESC LIMIT 1
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:resolution_written_target_recorded'); END;
--> statement-breakpoint
CREATE TRIGGER resolution_inspection_revision_append BEFORE INSERT ON resolution_inspection_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM resolution_inspection_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER resolution_inspection_revision_no_update BEFORE UPDATE ON resolution_inspection_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER resolution_inspection_revision_no_delete BEFORE DELETE ON resolution_inspection_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
-- 請求の対象は記録された議事録か決議の省略の提案に限る。
CREATE TRIGGER resolution_inspection_target BEFORE INSERT ON resolution_inspection_revisions
WHEN NOT (
  CASE json_extract(NEW.snapshot_json, '$.target.type')
    WHEN 'minutes' THEN EXISTS (
      SELECT 1 FROM resolution_minutes_revisions WHERE record_id = json_extract(NEW.snapshot_json, '$.target.meeting_id')
    )
    ELSE EXISTS (
      SELECT 1 FROM resolution_written_revisions WHERE record_id = json_extract(NEW.snapshot_json, '$.target.written_resolution_id')
    )
  END
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:resolution_inspection_target_not_found'); END;
--> statement-breakpoint
-- 応じたか拒んだ請求には版を足さず、対象、請求者、種類、理由、受け付けた日、裁判所の許可の参照は最初の版から変えない。
CREATE TRIGGER resolution_inspection_fixed BEFORE INSERT ON resolution_inspection_revisions
WHEN NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM resolution_inspection_revisions previous
  WHERE previous.record_id = NEW.record_id AND previous.revision = NEW.revision - 1
    AND json_extract(previous.snapshot_json, '$.status') = 'received'
    AND json_extract(previous.snapshot_json, '$.target') IS json_extract(NEW.snapshot_json, '$.target') AND json_extract(previous.snapshot_json, '$.requester') IS json_extract(NEW.snapshot_json, '$.requester') AND json_extract(previous.snapshot_json, '$.kinds') IS json_extract(NEW.snapshot_json, '$.kinds') AND json_extract(previous.snapshot_json, '$.stated_reason') IS json_extract(NEW.snapshot_json, '$.stated_reason') AND json_extract(previous.snapshot_json, '$.received_on') IS json_extract(NEW.snapshot_json, '$.received_on') AND json_extract(previous.snapshot_json, '$.court_permission') IS json_extract(NEW.snapshot_json, '$.court_permission')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:resolution_inspection_content_fixed'); END;
--> statement-breakpoint
INSERT OR IGNORE INTO system_iam_role_permissions (role_id, permission_key)
SELECT role.id, permission.value FROM system_iam_roles role
CROSS JOIN json_each('["resolution:read","resolution:write","resolution:decide","resolution:inspection"]') permission
WHERE role.key = 'company:root';

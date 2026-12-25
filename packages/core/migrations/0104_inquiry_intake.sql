-- 内容の無い問い合わせと理由の無い版を受け付け、台帳にいない相手の会社名、役職、メールアドレス、電話を、名前や住所と分けて
-- 持てるようにする。件名は1000字までにし、内容と経過の本文の長さは限らない。CHECKは後から変えられないので、版と経過の表を
-- 消して作り直し、行を戻してから索引とtriggerを作り直す。行を戻す間はtriggerが無いので、消去した版もそのまま残る。
CREATE TABLE _stage_inquiry_revisions AS SELECT * FROM inquiry_revisions;
--> statement-breakpoint
CREATE TABLE _stage_inquiry_entries AS SELECT * FROM inquiry_entries;
--> statement-breakpoint
DROP TABLE inquiry_revisions;
--> statement-breakpoint
DROP TABLE inquiry_entries;
--> statement-breakpoint
CREATE TABLE inquiry_revisions (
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
  CHECK (coalesce(json_type(snapshot_json, '$.reason'), 'null') = 'null' OR (typeof(json_extract(snapshot_json, '$.reason')) = 'text' AND length(json_extract(snapshot_json, '$.reason')) BETWEEN 1 AND 3000)),
  CHECK (json_type(snapshot_json, '$.subject') IS 'null' OR (typeof(json_extract(snapshot_json, '$.subject')) = 'text' AND length(json_extract(snapshot_json, '$.subject')) BETWEEN 1 AND 1000)),
  CHECK (coalesce(json_type(snapshot_json, '$.body'), '') IN ('null', 'text')),
  CHECK (json_extract(snapshot_json, '$.channel') IN ('email', 'phone', 'form', 'chat', 'in_person', 'other')),
  CHECK (typeof(json_extract(snapshot_json, '$.received_at')) = 'text'),
  CHECK (json_extract(snapshot_json, '$.requester.type') IN ('person', 'organization', 'counterparty', 'employee', 'unknown')),
  CHECK (json_type(snapshot_json, '$.customer_type') IS 'null' OR json_extract(snapshot_json, '$.customer_type') IN ('consumer', 'business')),
  CHECK (json_type(snapshot_json, '$.assignee_id') IS 'null' OR (typeof(json_extract(snapshot_json, '$.assignee_id')) = 'text' AND length(json_extract(snapshot_json, '$.assignee_id')) = 36)),
  CHECK (json_extract(snapshot_json, '$.status') IN ('new', 'in_progress', 'waiting_on_customer', 'resolved', 'closed', 'reopened'))
);
--> statement-breakpoint
CREATE TABLE inquiry_entries (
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
  CHECK (typeof(json_extract(snapshot_json, '$.inquiry_id')) = 'text' AND length(json_extract(snapshot_json, '$.inquiry_id')) = 36),
  CHECK (json_extract(snapshot_json, '$.kind') IN ('response', 'note')),
  CHECK (json_type(snapshot_json, '$.channel') IS 'null' OR json_extract(snapshot_json, '$.channel') IN ('email', 'phone', 'form', 'chat', 'in_person', 'other')),
  CHECK ((json_extract(snapshot_json, '$.kind') = 'response') = (json_type(snapshot_json, '$.channel') IS NOT 'null')),
  CHECK (json_type(snapshot_json, '$.corrects_id') IS 'null' OR (length(json_extract(snapshot_json, '$.corrects_id')) = 36 AND json_extract(snapshot_json, '$.corrects_id') IS NOT record_id)),
  CHECK (json_type(snapshot_json, '$.body') IS 'null' OR (typeof(json_extract(snapshot_json, '$.body')) = 'text' AND length(json_extract(snapshot_json, '$.body')) >= 1))
);
--> statement-breakpoint
INSERT INTO inquiry_revisions SELECT * FROM _stage_inquiry_revisions;
--> statement-breakpoint
INSERT INTO inquiry_entries SELECT * FROM _stage_inquiry_entries;
--> statement-breakpoint
DROP TABLE _stage_inquiry_revisions;
--> statement-breakpoint
DROP TABLE _stage_inquiry_entries;
--> statement-breakpoint
CREATE INDEX inquiry_requester_person ON inquiry_revisions(json_extract(snapshot_json, '$.requester.person_id')) WHERE json_extract(snapshot_json, '$.requester.person_id') IS NOT NULL;
--> statement-breakpoint
CREATE INDEX inquiry_requester_organization ON inquiry_revisions(json_extract(snapshot_json, '$.requester.organization_id')) WHERE json_extract(snapshot_json, '$.requester.organization_id') IS NOT NULL;
--> statement-breakpoint
CREATE INDEX inquiry_requester_counterparty ON inquiry_revisions(json_extract(snapshot_json, '$.requester.counterparty_id')) WHERE json_extract(snapshot_json, '$.requester.counterparty_id') IS NOT NULL;
--> statement-breakpoint
CREATE INDEX inquiry_assignee ON inquiry_revisions(json_extract(snapshot_json, '$.assignee_id')) WHERE json_extract(snapshot_json, '$.assignee_id') IS NOT NULL;
--> statement-breakpoint
-- 受け付けた日時は時差を含めて受け取ったまま残すので、時刻に直して並べる。
CREATE INDEX inquiry_received ON inquiry_revisions(julianday(json_extract(snapshot_json, '$.received_at')));
--> statement-breakpoint
CREATE INDEX inquiry_entry_inquiry ON inquiry_entries(json_extract(snapshot_json, '$.inquiry_id'));
--> statement-breakpoint
CREATE TRIGGER inquiry_revision_append BEFORE INSERT ON inquiry_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM inquiry_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER inquiry_revision_no_delete BEFORE DELETE ON inquiry_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER inquiry_revision_no_update BEFORE UPDATE ON inquiry_revisions
WHEN NOT (
  EXISTS (SELECT 1 FROM inquiry_erasures WHERE inquiry_id = OLD.record_id)
  AND NEW.record_id IS OLD.record_id AND NEW.revision IS OLD.revision
  AND NEW.actor_account_id IS OLD.actor_account_id AND NEW.request_id IS OLD.request_id
  AND NEW.idempotency_key IS OLD.idempotency_key AND NEW.recorded_at IS OLD.recorded_at
  AND NEW.snapshot_json IS json_replace(OLD.snapshot_json,
    '$.subject', NULL, '$.body', NULL, '$.reason', NULL,
    '$.requester.name', NULL, '$.requester.organization_name', NULL, '$.requester.title', NULL,
    '$.requester.email', NULL, '$.requester.phone', NULL, '$.requester.address', NULL)
)
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER inquiry_revision_texts BEFORE INSERT ON inquiry_revisions
WHEN json_type(NEW.snapshot_json, '$.subject') IS NOT 'text'
  OR json_type(NEW.snapshot_json, '$.body') IS NOT 'text'
  OR json_type(NEW.snapshot_json, '$.reason') IS 'null'
  OR (json_extract(NEW.snapshot_json, '$.requester.type') = 'unknown' AND coalesce(
    json_extract(NEW.snapshot_json, '$.requester.name'), json_extract(NEW.snapshot_json, '$.requester.organization_name'),
    json_extract(NEW.snapshot_json, '$.requester.email'), json_extract(NEW.snapshot_json, '$.requester.phone')) IS NULL)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inquiry_text_required'); END;
--> statement-breakpoint
CREATE TRIGGER inquiry_erased BEFORE INSERT ON inquiry_revisions
WHEN EXISTS (SELECT 1 FROM inquiry_erasures WHERE inquiry_id = NEW.record_id)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inquiry_erased'); END;
--> statement-breakpoint
CREATE TRIGGER inquiry_first_new BEFORE INSERT ON inquiry_revisions
WHEN NEW.revision = 1 AND json_extract(NEW.snapshot_json, '$.status') IS NOT 'new'
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inquiry_status_invalid'); END;
--> statement-breakpoint
-- 台帳にいない相手の項目は、分けて持つ前の版には無く、分けた後の版では無い値が null になる。null を除いてから比べる。
CREATE TRIGGER inquiry_content_fixed BEFORE INSERT ON inquiry_revisions
WHEN NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM inquiry_revisions first
  WHERE first.record_id = NEW.record_id AND first.revision = 1
    AND json_extract(first.snapshot_json, '$.subject') IS json_extract(NEW.snapshot_json, '$.subject')
    AND json_extract(first.snapshot_json, '$.body') IS json_extract(NEW.snapshot_json, '$.body')
    AND json_extract(first.snapshot_json, '$.channel') IS json_extract(NEW.snapshot_json, '$.channel')
    AND json_extract(first.snapshot_json, '$.received_at') IS json_extract(NEW.snapshot_json, '$.received_at')
    AND json_patch('{}', json_extract(first.snapshot_json, '$.requester')) IS json_patch('{}', json_extract(NEW.snapshot_json, '$.requester'))
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inquiry_content_fixed'); END;
--> statement-breakpoint
CREATE TRIGGER inquiry_transition BEFORE INSERT ON inquiry_revisions
WHEN NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM inquiry_revisions previous
  WHERE previous.record_id = NEW.record_id AND previous.revision = NEW.revision - 1
    AND (
      (json_extract(previous.snapshot_json, '$.status') = json_extract(NEW.snapshot_json, '$.status')
        AND json_extract(previous.snapshot_json, '$.status') <> 'closed')
      OR json_extract(previous.snapshot_json, '$.status') || '>' || json_extract(NEW.snapshot_json, '$.status') IN (
        'new>in_progress', 'new>waiting_on_customer', 'new>resolved', 'new>closed',
        'in_progress>waiting_on_customer', 'in_progress>resolved', 'in_progress>closed',
        'waiting_on_customer>in_progress', 'waiting_on_customer>resolved', 'waiting_on_customer>closed',
        'resolved>closed', 'resolved>reopened', 'closed>reopened',
        'reopened>in_progress', 'reopened>waiting_on_customer', 'reopened>resolved', 'reopened>closed'
      )
    )
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inquiry_transition_invalid'); END;
--> statement-breakpoint
CREATE TRIGGER inquiry_entry_no_delete BEFORE DELETE ON inquiry_entries
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER inquiry_entry_no_update BEFORE UPDATE ON inquiry_entries
WHEN NOT (
  EXISTS (SELECT 1 FROM inquiry_erasures WHERE inquiry_id = json_extract(OLD.snapshot_json, '$.inquiry_id'))
  AND NEW.record_id IS OLD.record_id AND NEW.revision IS OLD.revision
  AND NEW.actor_account_id IS OLD.actor_account_id AND NEW.request_id IS OLD.request_id
  AND NEW.idempotency_key IS OLD.idempotency_key AND NEW.recorded_at IS OLD.recorded_at
  AND NEW.snapshot_json IS json_replace(OLD.snapshot_json, '$.body', NULL)
)
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER inquiry_entry_text BEFORE INSERT ON inquiry_entries
WHEN json_type(NEW.snapshot_json, '$.body') IS NOT 'text'
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inquiry_text_required'); END;
--> statement-breakpoint
CREATE TRIGGER inquiry_entry_open BEFORE INSERT ON inquiry_entries
WHEN EXISTS (SELECT 1 FROM inquiry_erasures WHERE inquiry_id = json_extract(NEW.snapshot_json, '$.inquiry_id'))
  OR coalesce((
    SELECT json_extract(snapshot_json, '$.status') FROM inquiry_revisions
    WHERE record_id = json_extract(NEW.snapshot_json, '$.inquiry_id')
    ORDER BY revision DESC LIMIT 1
  ), 'closed') = 'closed'
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inquiry_closed'); END;
--> statement-breakpoint
CREATE TRIGGER inquiry_entry_correction BEFORE INSERT ON inquiry_entries
WHEN json_type(NEW.snapshot_json, '$.corrects_id') IS 'text' AND (
  NOT EXISTS (
    SELECT 1 FROM inquiry_entries corrected
    WHERE corrected.record_id = json_extract(NEW.snapshot_json, '$.corrects_id')
      AND json_extract(corrected.snapshot_json, '$.inquiry_id') IS json_extract(NEW.snapshot_json, '$.inquiry_id')
      AND json_extract(corrected.snapshot_json, '$.kind') IS json_extract(NEW.snapshot_json, '$.kind')
  )
  OR EXISTS (
    SELECT 1 FROM inquiry_entries other
    WHERE json_extract(other.snapshot_json, '$.corrects_id') = json_extract(NEW.snapshot_json, '$.corrects_id')
  )
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inquiry_entry_correction_invalid'); END;
--> statement-breakpoint
CREATE TRIGGER inquiry_entry_subject BEFORE INSERT ON inquiry_entries
WHEN NOT EXISTS (SELECT 1 FROM inquiry_revisions WHERE record_id = json_extract(NEW.snapshot_json, '$.inquiry_id'))
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inquiry_entry_subject_unknown'); END;

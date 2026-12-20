-- 問い合わせと対応の経過、台帳にいない相手の結び付け、カスタマーハラスメントの事案、内容の消去の記録を加える。
-- 版と経過は追記だけで、消去の記録がある問い合わせに限り、自由記述を null に置き換える更新だけを許す。
CREATE TABLE inquiry_erasures (
  inquiry_id TEXT PRIMARY KEY NOT NULL CHECK (length(inquiry_id) = 36),
  actor_account_id TEXT NOT NULL REFERENCES system_accounts(id) ON DELETE RESTRICT,
  request_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) = 36),
  erased_at TEXT NOT NULL,
  basis TEXT NOT NULL CHECK (basis IN ('retention_expired', 'individual_number')),
  revision INTEGER NOT NULL CHECK (revision > 0),
  UNIQUE (actor_account_id, idempotency_key)
);
--> statement-breakpoint
CREATE TRIGGER inquiry_erasure_no_update BEFORE UPDATE ON inquiry_erasures
BEGIN SELECT raise(ABORT, 'inquiry_erasure_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER inquiry_erasure_no_delete BEFORE DELETE ON inquiry_erasures
BEGIN SELECT raise(ABORT, 'inquiry_erasure_retained'); END;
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
  CHECK (json_type(snapshot_json, '$.reason') IS 'null' OR (typeof(json_extract(snapshot_json, '$.reason')) = 'text' AND length(json_extract(snapshot_json, '$.reason')) BETWEEN 1 AND 3000)),
  CHECK (json_type(snapshot_json, '$.subject') IS 'null' OR (typeof(json_extract(snapshot_json, '$.subject')) = 'text' AND length(json_extract(snapshot_json, '$.subject')) BETWEEN 1 AND 200)),
  CHECK (json_type(snapshot_json, '$.body') IS 'null' OR (typeof(json_extract(snapshot_json, '$.body')) = 'text' AND length(json_extract(snapshot_json, '$.body')) BETWEEN 1 AND 20000)),
  CHECK (json_extract(snapshot_json, '$.channel') IN ('email', 'phone', 'form', 'chat', 'in_person', 'other')),
  CHECK (typeof(json_extract(snapshot_json, '$.received_at')) = 'text'),
  CHECK (json_extract(snapshot_json, '$.requester.type') IN ('person', 'organization', 'counterparty', 'employee', 'unknown')),
  CHECK (json_type(snapshot_json, '$.customer_type') IS 'null' OR json_extract(snapshot_json, '$.customer_type') IN ('consumer', 'business')),
  CHECK (json_type(snapshot_json, '$.assignee_id') IS 'null' OR (typeof(json_extract(snapshot_json, '$.assignee_id')) = 'text' AND length(json_extract(snapshot_json, '$.assignee_id')) = 36)),
  CHECK (json_extract(snapshot_json, '$.status') IN ('new', 'in_progress', 'waiting_on_customer', 'resolved', 'closed', 'reopened'))
);
--> statement-breakpoint
CREATE INDEX inquiry_requester_person ON inquiry_revisions(json_extract(snapshot_json, '$.requester.person_id'));
--> statement-breakpoint
CREATE INDEX inquiry_assignee ON inquiry_revisions(json_extract(snapshot_json, '$.assignee_id'));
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
    '$.subject', NULL, '$.body', NULL, '$.reason', NULL, '$.requester.name', NULL, '$.requester.address', NULL)
)
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER inquiry_revision_texts BEFORE INSERT ON inquiry_revisions
WHEN json_type(NEW.snapshot_json, '$.subject') IS NOT 'text'
  OR json_type(NEW.snapshot_json, '$.body') IS NOT 'text'
  OR json_type(NEW.snapshot_json, '$.reason') IS NOT 'text'
  OR (json_extract(NEW.snapshot_json, '$.requester.type') = 'unknown' AND json_type(NEW.snapshot_json, '$.requester.name') IS NOT 'text')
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
CREATE TRIGGER inquiry_content_fixed BEFORE INSERT ON inquiry_revisions
WHEN NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM inquiry_revisions first
  WHERE first.record_id = NEW.record_id AND first.revision = 1
    AND json_extract(first.snapshot_json, '$.subject') IS json_extract(NEW.snapshot_json, '$.subject')
    AND json_extract(first.snapshot_json, '$.body') IS json_extract(NEW.snapshot_json, '$.body')
    AND json_extract(first.snapshot_json, '$.channel') IS json_extract(NEW.snapshot_json, '$.channel')
    AND json_extract(first.snapshot_json, '$.received_at') IS json_extract(NEW.snapshot_json, '$.received_at')
    AND json_extract(first.snapshot_json, '$.requester') IS json_extract(NEW.snapshot_json, '$.requester')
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
CREATE TRIGGER inquiry_erasure_known BEFORE INSERT ON inquiry_erasures
WHEN NOT EXISTS (SELECT 1 FROM inquiry_revisions WHERE record_id = NEW.inquiry_id)
BEGIN SELECT raise(ABORT, 'inquiry_erasure_subject_unknown'); END;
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
  CHECK (json_type(snapshot_json, '$.body') IS 'null' OR (typeof(json_extract(snapshot_json, '$.body')) = 'text' AND length(json_extract(snapshot_json, '$.body')) BETWEEN 1 AND 20000))
);
--> statement-breakpoint
CREATE INDEX inquiry_entry_inquiry ON inquiry_entries(json_extract(snapshot_json, '$.inquiry_id'));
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
CREATE TABLE inquiry_link_revisions (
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
  CHECK (json_type(snapshot_json, '$.reason') IS 'null' OR (typeof(json_extract(snapshot_json, '$.reason')) = 'text' AND length(json_extract(snapshot_json, '$.reason')) BETWEEN 1 AND 3000)),
  CHECK (typeof(json_extract(snapshot_json, '$.inquiry_id')) = 'text' AND length(json_extract(snapshot_json, '$.inquiry_id')) = 36),
  CHECK (
    (json_extract(snapshot_json, '$.target.type') = 'person' AND length(json_extract(snapshot_json, '$.target.person_id')) = 36)
    OR (json_extract(snapshot_json, '$.target.type') = 'organization' AND length(json_extract(snapshot_json, '$.target.organization_id')) = 36)
  ),
  CHECK (json_extract(snapshot_json, '$.basis') IN ('human_confirmed', 'corporate_number_match')),
  CHECK (json_extract(snapshot_json, '$.basis') = 'human_confirmed' OR (json_extract(snapshot_json, '$.target.type') = 'organization' AND json_extract(snapshot_json, '$.evidence') = 'corporate_number')),
  CHECK (json_extract(snapshot_json, '$.evidence') IN ('reply', 'call', 'document', 'meeting', 'corporate_number', 'other')),
  CHECK (json_extract(snapshot_json, '$.status') IN ('proposed', 'confirmed', 'rejected', 'withdrawn'))
);
--> statement-breakpoint
CREATE INDEX inquiry_link_inquiry ON inquiry_link_revisions(json_extract(snapshot_json, '$.inquiry_id'));
--> statement-breakpoint
CREATE INDEX inquiry_link_person ON inquiry_link_revisions(json_extract(snapshot_json, '$.target.person_id'));
--> statement-breakpoint
CREATE TRIGGER inquiry_link_revision_append BEFORE INSERT ON inquiry_link_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM inquiry_link_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER inquiry_link_revision_no_delete BEFORE DELETE ON inquiry_link_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER inquiry_link_revision_no_update BEFORE UPDATE ON inquiry_link_revisions
WHEN NOT (
  EXISTS (SELECT 1 FROM inquiry_erasures WHERE inquiry_id = json_extract(OLD.snapshot_json, '$.inquiry_id'))
  AND NEW.record_id IS OLD.record_id AND NEW.revision IS OLD.revision
  AND NEW.actor_account_id IS OLD.actor_account_id AND NEW.request_id IS OLD.request_id
  AND NEW.idempotency_key IS OLD.idempotency_key AND NEW.recorded_at IS OLD.recorded_at
  AND NEW.snapshot_json IS json_replace(OLD.snapshot_json, '$.reason', NULL)
)
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER inquiry_link_text BEFORE INSERT ON inquiry_link_revisions
WHEN json_type(NEW.snapshot_json, '$.reason') IS NOT 'text'
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inquiry_text_required'); END;
--> statement-breakpoint
CREATE TRIGGER inquiry_link_subject BEFORE INSERT ON inquiry_link_revisions
WHEN EXISTS (SELECT 1 FROM inquiry_erasures WHERE inquiry_id = json_extract(NEW.snapshot_json, '$.inquiry_id'))
  OR coalesce((
    SELECT json_extract(snapshot_json, '$.requester.type') FROM inquiry_revisions
    WHERE record_id = json_extract(NEW.snapshot_json, '$.inquiry_id') AND revision = 1
  ), '') <> 'unknown'
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inquiry_requester_not_unknown'); END;
--> statement-breakpoint
CREATE TRIGGER inquiry_link_subject_fixed BEFORE INSERT ON inquiry_link_revisions
WHEN NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM inquiry_link_revisions first
  WHERE first.record_id = NEW.record_id AND first.revision = 1
    AND json_extract(first.snapshot_json, '$.inquiry_id') IS json_extract(NEW.snapshot_json, '$.inquiry_id')
    AND json_extract(first.snapshot_json, '$.target') IS json_extract(NEW.snapshot_json, '$.target')
    AND json_extract(first.snapshot_json, '$.basis') IS json_extract(NEW.snapshot_json, '$.basis')
    AND json_extract(first.snapshot_json, '$.evidence') IS json_extract(NEW.snapshot_json, '$.evidence')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inquiry_link_subject_fixed'); END;
--> statement-breakpoint
CREATE TRIGGER inquiry_link_transition BEFORE INSERT ON inquiry_link_revisions
WHEN (NEW.revision = 1 AND json_extract(NEW.snapshot_json, '$.status') NOT IN ('proposed', 'confirmed'))
  OR (NEW.revision > 1 AND NOT EXISTS (
    SELECT 1 FROM inquiry_link_revisions previous
    WHERE previous.record_id = NEW.record_id AND previous.revision = NEW.revision - 1
      AND json_extract(previous.snapshot_json, '$.status') || '>' || json_extract(NEW.snapshot_json, '$.status')
        IN ('proposed>confirmed', 'proposed>rejected', 'confirmed>withdrawn')
  ))
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inquiry_link_transition_invalid'); END;
--> statement-breakpoint
CREATE TRIGGER inquiry_link_confirmed_once BEFORE INSERT ON inquiry_link_revisions
WHEN json_extract(NEW.snapshot_json, '$.status') = 'confirmed' AND EXISTS (
  SELECT 1 FROM inquiry_link_revisions other
  WHERE other.record_id <> NEW.record_id
    AND json_extract(other.snapshot_json, '$.inquiry_id') = json_extract(NEW.snapshot_json, '$.inquiry_id')
    AND json_extract(other.snapshot_json, '$.status') = 'confirmed'
    AND other.revision = (SELECT max(v.revision) FROM inquiry_link_revisions v WHERE v.record_id = other.record_id)
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inquiry_link_already_confirmed'); END;
--> statement-breakpoint
CREATE TABLE inquiry_harassment_revisions (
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
  CHECK (json_type(snapshot_json, '$.reason') IS 'null' OR (typeof(json_extract(snapshot_json, '$.reason')) = 'text' AND length(json_extract(snapshot_json, '$.reason')) BETWEEN 1 AND 3000)),
  CHECK (typeof(json_extract(snapshot_json, '$.inquiry_id')) = 'text' AND length(json_extract(snapshot_json, '$.inquiry_id')) = 36),
  CHECK (json_extract(snapshot_json, '$.raised_on') GLOB '[12][0-9][0-9][0-9]-[01][0-9]-[0-3][0-9]'),
  CHECK (typeof(json_extract(snapshot_json, '$.raised_by_employee_id')) = 'text' AND length(json_extract(snapshot_json, '$.raised_by_employee_id')) = 36),
  CHECK ((revision = 1 AND json_extract(snapshot_json, '$.action') = 'flagged') OR (revision = 2 AND json_extract(snapshot_json, '$.action') = 'escalated')),
  CHECK ((json_extract(snapshot_json, '$.action') = 'escalated') = (json_type(snapshot_json, '$.escalated_to') = 'text'))
);
--> statement-breakpoint
CREATE INDEX inquiry_harassment_inquiry ON inquiry_harassment_revisions(json_extract(snapshot_json, '$.inquiry_id'));
--> statement-breakpoint
CREATE TRIGGER inquiry_harassment_revision_append BEFORE INSERT ON inquiry_harassment_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM inquiry_harassment_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER inquiry_harassment_revision_no_delete BEFORE DELETE ON inquiry_harassment_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER inquiry_harassment_revision_no_update BEFORE UPDATE ON inquiry_harassment_revisions
WHEN NOT (
  EXISTS (SELECT 1 FROM inquiry_erasures WHERE inquiry_id = json_extract(OLD.snapshot_json, '$.inquiry_id'))
  AND NEW.record_id IS OLD.record_id AND NEW.revision IS OLD.revision
  AND NEW.actor_account_id IS OLD.actor_account_id AND NEW.request_id IS OLD.request_id
  AND NEW.idempotency_key IS OLD.idempotency_key AND NEW.recorded_at IS OLD.recorded_at
  AND NEW.snapshot_json IS json_replace(OLD.snapshot_json, '$.reason', NULL)
)
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER inquiry_harassment_text BEFORE INSERT ON inquiry_harassment_revisions
WHEN json_type(NEW.snapshot_json, '$.reason') IS NOT 'text'
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inquiry_text_required'); END;
--> statement-breakpoint
CREATE TRIGGER inquiry_harassment_subject BEFORE INSERT ON inquiry_harassment_revisions
WHEN EXISTS (SELECT 1 FROM inquiry_erasures WHERE inquiry_id = json_extract(NEW.snapshot_json, '$.inquiry_id'))
  OR NOT EXISTS (SELECT 1 FROM inquiry_revisions WHERE record_id = json_extract(NEW.snapshot_json, '$.inquiry_id'))
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inquiry_harassment_subject_unknown'); END;
--> statement-breakpoint
CREATE TRIGGER inquiry_harassment_subject_fixed BEFORE INSERT ON inquiry_harassment_revisions
WHEN NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM inquiry_harassment_revisions first
  WHERE first.record_id = NEW.record_id AND first.revision = 1
    AND json_extract(first.snapshot_json, '$.inquiry_id') IS json_extract(NEW.snapshot_json, '$.inquiry_id')
    AND json_extract(first.snapshot_json, '$.raised_on') IS json_extract(NEW.snapshot_json, '$.raised_on')
    AND json_extract(first.snapshot_json, '$.raised_by_employee_id') IS json_extract(NEW.snapshot_json, '$.raised_by_employee_id')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inquiry_harassment_subject_fixed'); END;
--> statement-breakpoint
CREATE TRIGGER inquiry_harassment_once BEFORE INSERT ON inquiry_harassment_revisions
WHEN NEW.revision = 1 AND EXISTS (
  SELECT 1 FROM inquiry_harassment_revisions other
  WHERE json_extract(other.snapshot_json, '$.inquiry_id') = json_extract(NEW.snapshot_json, '$.inquiry_id')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inquiry_harassment_exists'); END;
--> statement-breakpoint
CREATE TRIGGER inquiry_entry_subject BEFORE INSERT ON inquiry_entries
WHEN NOT EXISTS (SELECT 1 FROM inquiry_revisions WHERE record_id = json_extract(NEW.snapshot_json, '$.inquiry_id'))
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:inquiry_entry_subject_unknown'); END;
--> statement-breakpoint
INSERT OR IGNORE INTO system_iam_role_permissions (role_id, permission_key)
SELECT role.id, permission.value FROM system_iam_roles role
CROSS JOIN json_each('["inquiry:read","inquiry:write","inquiry:link","inquiry:harassment","inquiry:escalated:read","inquiry:disclose","inquiry:erase"]') permission
WHERE role.key = 'company:root';

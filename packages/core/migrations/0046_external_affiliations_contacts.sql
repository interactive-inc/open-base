-- 社外の人物の所属、所属の決裁の流れでの役割、所属へのメモ、社外の連絡先を加え、取引先に主体の組織か人物を持たせる。
-- 旧来の社外担当者（contact_catalog_revisions）は人物、所属、連絡先に写し、追記も拒否する読み取りだけの表として残す。
CREATE TABLE affiliation_revisions (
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
  CHECK (typeof(json_extract(snapshot_json, '$.reason')) = 'text' AND length(json_extract(snapshot_json, '$.reason')) BETWEEN 1 AND 3000),
  CHECK (typeof(json_extract(snapshot_json, '$.person_id')) = 'text' AND length(json_extract(snapshot_json, '$.person_id')) = 36),
  CHECK (typeof(json_extract(snapshot_json, '$.organization_id')) = 'text' AND length(json_extract(snapshot_json, '$.organization_id')) = 36),
  CHECK (json_type(snapshot_json, '$.department_id') IS 'null' OR (typeof(json_extract(snapshot_json, '$.department_id')) = 'text' AND length(json_extract(snapshot_json, '$.department_id')) = 36)),
  CHECK (json_type(snapshot_json, '$.title') IS 'null' OR (typeof(json_extract(snapshot_json, '$.title')) = 'text' AND length(json_extract(snapshot_json, '$.title')) BETWEEN 1 AND 200)),
  CHECK (json_extract(snapshot_json, '$.starts_on') GLOB '[12][0-9][0-9][0-9]-[01][0-9]-[0-3][0-9]'),
  CHECK (json_type(snapshot_json, '$.ends_on') IS 'null' OR (json_extract(snapshot_json, '$.ends_on') GLOB '[12][0-9][0-9][0-9]-[01][0-9]-[0-3][0-9]' AND json_extract(snapshot_json, '$.ends_on') > json_extract(snapshot_json, '$.starts_on'))),
  CHECK ((json_type(snapshot_json, '$.ending') IS 'null') = (json_type(snapshot_json, '$.ends_on') IS 'null')),
  CHECK (json_type(snapshot_json, '$.ending') IS 'null' OR json_extract(snapshot_json, '$.ending.type') IN ('left', 'unknown') OR (json_extract(snapshot_json, '$.ending.type') = 'transferred' AND typeof(json_extract(snapshot_json, '$.ending.next_id')) = 'text' AND json_extract(snapshot_json, '$.ending.next_id') IS NOT record_id)),
  CHECK (json_extract(snapshot_json, '$.status') IN ('active', 'voided'))
);
--> statement-breakpoint
CREATE INDEX affiliation_person ON affiliation_revisions(json_extract(snapshot_json, '$.person_id'));
--> statement-breakpoint
CREATE INDEX affiliation_organization ON affiliation_revisions(json_extract(snapshot_json, '$.organization_id'));
--> statement-breakpoint
CREATE TRIGGER affiliation_revision_append BEFORE INSERT ON affiliation_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM affiliation_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER affiliation_revision_no_update BEFORE UPDATE ON affiliation_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER affiliation_revision_no_delete BEFORE DELETE ON affiliation_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER affiliation_subject_fixed BEFORE INSERT ON affiliation_revisions
WHEN NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM affiliation_revisions first
  WHERE first.record_id = NEW.record_id AND first.revision = 1
    AND json_extract(first.snapshot_json, '$.person_id') IS json_extract(NEW.snapshot_json, '$.person_id')
    AND json_extract(first.snapshot_json, '$.organization_id') IS json_extract(NEW.snapshot_json, '$.organization_id')
    AND json_extract(first.snapshot_json, '$.department_id') IS json_extract(NEW.snapshot_json, '$.department_id')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:affiliation_subject_fixed'); END;
--> statement-breakpoint
CREATE TRIGGER affiliation_final BEFORE INSERT ON affiliation_revisions
WHEN EXISTS (
  SELECT 1 FROM affiliation_revisions
  WHERE record_id = NEW.record_id AND json_extract(snapshot_json, '$.status') = 'voided'
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:affiliation_voided'); END;
--> statement-breakpoint
CREATE TRIGGER affiliation_no_overlap BEFORE INSERT ON affiliation_revisions
WHEN json_extract(NEW.snapshot_json, '$.status') = 'active' AND EXISTS (
  SELECT 1 FROM affiliation_revisions other
  WHERE other.record_id != NEW.record_id
    AND json_extract(other.snapshot_json, '$.person_id') = json_extract(NEW.snapshot_json, '$.person_id')
    AND other.revision = (SELECT max(v.revision) FROM affiliation_revisions v WHERE v.record_id = other.record_id)
    AND json_extract(other.snapshot_json, '$.status') = 'active'
    AND json_extract(other.snapshot_json, '$.organization_id') = json_extract(NEW.snapshot_json, '$.organization_id')
    AND json_extract(other.snapshot_json, '$.department_id') IS json_extract(NEW.snapshot_json, '$.department_id')
    AND (json_extract(other.snapshot_json, '$.ends_on') IS NULL OR json_extract(NEW.snapshot_json, '$.starts_on') < json_extract(other.snapshot_json, '$.ends_on'))
    AND (json_extract(NEW.snapshot_json, '$.ends_on') IS NULL OR json_extract(other.snapshot_json, '$.starts_on') < json_extract(NEW.snapshot_json, '$.ends_on'))
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:affiliation_overlap'); END;
--> statement-breakpoint
CREATE TRIGGER affiliation_transfer_target BEFORE INSERT ON affiliation_revisions
WHEN json_extract(NEW.snapshot_json, '$.status') = 'active'
  AND json_extract(NEW.snapshot_json, '$.ending.type') = 'transferred'
  AND NOT EXISTS (
    SELECT 1 FROM affiliation_revisions next
    WHERE next.record_id = json_extract(NEW.snapshot_json, '$.ending.next_id')
      AND next.revision = (SELECT max(v.revision) FROM affiliation_revisions v WHERE v.record_id = next.record_id)
      AND json_extract(next.snapshot_json, '$.status') = 'active'
      AND json_extract(next.snapshot_json, '$.person_id') = json_extract(NEW.snapshot_json, '$.person_id')
      AND json_extract(next.snapshot_json, '$.organization_id') = json_extract(NEW.snapshot_json, '$.organization_id')
      AND json_extract(next.snapshot_json, '$.starts_on') = json_extract(NEW.snapshot_json, '$.ends_on')
  )
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:affiliation_transfer_target_invalid'); END;
--> statement-breakpoint
CREATE TABLE affiliation_role_revisions (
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
  CHECK (typeof(json_extract(snapshot_json, '$.reason')) = 'text' AND length(json_extract(snapshot_json, '$.reason')) BETWEEN 1 AND 3000),
  CHECK (typeof(json_extract(snapshot_json, '$.affiliation_id')) = 'text' AND length(json_extract(snapshot_json, '$.affiliation_id')) = 36),
  CHECK (json_extract(snapshot_json, '$.role') IN ('drafter', 'approver', 'influencer', 'user')),
  CHECK (json_extract(snapshot_json, '$.evidence') IN ('business_card', 'self_reported', 'inferred', 'meeting', 'document', 'other')),
  CHECK (json_extract(snapshot_json, '$.checked_on') GLOB '[12][0-9][0-9][0-9]-[01][0-9]-[0-3][0-9]'),
  CHECK (json_extract(snapshot_json, '$.status') IN ('active', 'retracted'))
);
--> statement-breakpoint
CREATE INDEX affiliation_role_affiliation ON affiliation_role_revisions(json_extract(snapshot_json, '$.affiliation_id'));
--> statement-breakpoint
CREATE TRIGGER affiliation_role_revision_append BEFORE INSERT ON affiliation_role_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM affiliation_role_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER affiliation_role_revision_no_update BEFORE UPDATE ON affiliation_role_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER affiliation_role_revision_no_delete BEFORE DELETE ON affiliation_role_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER affiliation_role_subject_fixed BEFORE INSERT ON affiliation_role_revisions
WHEN NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM affiliation_role_revisions first
  WHERE first.record_id = NEW.record_id AND first.revision = 1
    AND json_extract(first.snapshot_json, '$.affiliation_id') IS json_extract(NEW.snapshot_json, '$.affiliation_id')
    AND json_extract(first.snapshot_json, '$.role') IS json_extract(NEW.snapshot_json, '$.role')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:affiliation_role_subject_fixed'); END;
--> statement-breakpoint
CREATE TRIGGER affiliation_role_final BEFORE INSERT ON affiliation_role_revisions
WHEN EXISTS (
  SELECT 1 FROM affiliation_role_revisions
  WHERE record_id = NEW.record_id AND json_extract(snapshot_json, '$.status') = 'retracted'
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:affiliation_role_retracted'); END;
--> statement-breakpoint
CREATE TRIGGER affiliation_role_subject_known BEFORE INSERT ON affiliation_role_revisions
WHEN NOT EXISTS (
  SELECT 1 FROM affiliation_revisions WHERE record_id = json_extract(NEW.snapshot_json, '$.affiliation_id')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:affiliation_role_subject_unknown'); END;
--> statement-breakpoint
CREATE TRIGGER affiliation_role_once BEFORE INSERT ON affiliation_role_revisions
WHEN json_extract(NEW.snapshot_json, '$.status') = 'active' AND EXISTS (
  SELECT 1 FROM affiliation_role_revisions other
  WHERE other.record_id != NEW.record_id
    AND json_extract(other.snapshot_json, '$.affiliation_id') = json_extract(NEW.snapshot_json, '$.affiliation_id')
    AND json_extract(other.snapshot_json, '$.role') = json_extract(NEW.snapshot_json, '$.role')
    AND other.revision = (SELECT max(v.revision) FROM affiliation_role_revisions v WHERE v.record_id = other.record_id)
    AND json_extract(other.snapshot_json, '$.status') = 'active'
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:affiliation_role_taken'); END;
--> statement-breakpoint
CREATE TABLE affiliation_note_revisions (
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
  CHECK (typeof(json_extract(snapshot_json, '$.reason')) = 'text' AND length(json_extract(snapshot_json, '$.reason')) BETWEEN 1 AND 3000),
  CHECK (typeof(json_extract(snapshot_json, '$.affiliation_id')) = 'text' AND length(json_extract(snapshot_json, '$.affiliation_id')) = 36),
  CHECK (typeof(json_extract(snapshot_json, '$.body')) = 'text' AND length(json_extract(snapshot_json, '$.body')) BETWEEN 1 AND 10000),
  CHECK (json_extract(snapshot_json, '$.status') IN ('active', 'retracted'))
);
--> statement-breakpoint
CREATE INDEX affiliation_note_affiliation ON affiliation_note_revisions(json_extract(snapshot_json, '$.affiliation_id'));
--> statement-breakpoint
CREATE TRIGGER affiliation_note_revision_append BEFORE INSERT ON affiliation_note_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM affiliation_note_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER affiliation_note_revision_no_update BEFORE UPDATE ON affiliation_note_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER affiliation_note_revision_no_delete BEFORE DELETE ON affiliation_note_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER affiliation_note_subject_fixed BEFORE INSERT ON affiliation_note_revisions
WHEN NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM affiliation_note_revisions first
  WHERE first.record_id = NEW.record_id AND first.revision = 1
    AND json_extract(first.snapshot_json, '$.affiliation_id') IS json_extract(NEW.snapshot_json, '$.affiliation_id')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:affiliation_note_subject_fixed'); END;
--> statement-breakpoint
CREATE TRIGGER affiliation_note_final BEFORE INSERT ON affiliation_note_revisions
WHEN EXISTS (
  SELECT 1 FROM affiliation_note_revisions
  WHERE record_id = NEW.record_id AND json_extract(snapshot_json, '$.status') = 'retracted'
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:affiliation_note_retracted'); END;
--> statement-breakpoint
CREATE TRIGGER affiliation_note_subject_known BEFORE INSERT ON affiliation_note_revisions
WHEN NOT EXISTS (
  SELECT 1 FROM affiliation_revisions WHERE record_id = json_extract(NEW.snapshot_json, '$.affiliation_id')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:affiliation_note_subject_unknown'); END;
--> statement-breakpoint
CREATE TABLE contact_revisions (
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
  CHECK (typeof(json_extract(snapshot_json, '$.reason')) = 'text' AND length(json_extract(snapshot_json, '$.reason')) BETWEEN 1 AND 3000),
  CHECK (
    (json_extract(snapshot_json, '$.owner.type') = 'person' AND length(json_extract(snapshot_json, '$.owner.person_id')) = 36)
    OR (json_extract(snapshot_json, '$.owner.type') = 'affiliation' AND length(json_extract(snapshot_json, '$.owner.affiliation_id')) = 36)
    OR (json_extract(snapshot_json, '$.owner.type') = 'organization' AND length(json_extract(snapshot_json, '$.owner.organization_id')) = 36)
    OR (json_extract(snapshot_json, '$.owner.type') = 'department' AND length(json_extract(snapshot_json, '$.owner.organization_id')) = 36 AND length(json_extract(snapshot_json, '$.owner.department_id')) = 36)
  ),
  CHECK (
    (json_extract(snapshot_json, '$.channel.type') = 'email' AND typeof(json_extract(snapshot_json, '$.channel.address')) = 'text' AND length(json_extract(snapshot_json, '$.channel.address')) BETWEEN 3 AND 254 AND instr(json_extract(snapshot_json, '$.channel.address'), '@') > 1)
    OR (json_extract(snapshot_json, '$.channel.type') = 'phone' AND typeof(json_extract(snapshot_json, '$.channel.number')) = 'text' AND length(json_extract(snapshot_json, '$.channel.number')) BETWEEN 1 AND 50)
    OR (json_extract(snapshot_json, '$.channel.type') = 'address' AND json_type(snapshot_json, '$.channel.lines') = 'array' AND json_array_length(snapshot_json, '$.channel.lines') BETWEEN 1 AND 4)
  ),
  CHECK (json_extract(snapshot_json, '$.purpose') IN ('general', 'work', 'billing', 'shipping')),
  CHECK (json_type(snapshot_json, '$.valid_from') IS 'null' OR json_extract(snapshot_json, '$.valid_from') GLOB '[12][0-9][0-9][0-9]-[01][0-9]-[0-3][0-9]'),
  CHECK (json_type(snapshot_json, '$.valid_until') IS 'null' OR json_extract(snapshot_json, '$.valid_until') GLOB '[12][0-9][0-9][0-9]-[01][0-9]-[0-3][0-9]'),
  CHECK (json_type(snapshot_json, '$.valid_from') IS 'null' OR json_type(snapshot_json, '$.valid_until') IS 'null' OR json_extract(snapshot_json, '$.valid_from') < json_extract(snapshot_json, '$.valid_until')),
  CHECK (json_type(snapshot_json, '$.marketing_email') IS 'null' OR (
    json_extract(snapshot_json, '$.channel.type') = 'email'
    AND (json_type(snapshot_json, '$.marketing_email.consent') IS 'null' OR (
      json_extract(snapshot_json, '$.marketing_email.consent.on') GLOB '[12][0-9][0-9][0-9]-[01][0-9]-[0-3][0-9]'
      AND json_extract(snapshot_json, '$.marketing_email.consent.evidence.kind') IN ('form', 'document', 'email', 'verbal', 'business_card', 'other')
    ))
    AND (json_type(snapshot_json, '$.marketing_email.refusal') IS 'null' OR (
      json_extract(snapshot_json, '$.marketing_email.refusal.on') GLOB '[12][0-9][0-9][0-9]-[01][0-9]-[0-3][0-9]'
      AND json_extract(snapshot_json, '$.marketing_email.refusal.evidence.kind') IN ('form', 'document', 'email', 'verbal', 'business_card', 'other')
    ))
  )),
  CHECK (json_extract(snapshot_json, '$.status') IN ('active', 'voided'))
);
--> statement-breakpoint
CREATE INDEX contact_owner_person ON contact_revisions(json_extract(snapshot_json, '$.owner.person_id'));
--> statement-breakpoint
CREATE INDEX contact_owner_organization ON contact_revisions(json_extract(snapshot_json, '$.owner.organization_id'));
--> statement-breakpoint
CREATE TRIGGER contact_revision_append BEFORE INSERT ON contact_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM contact_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER contact_revision_no_update BEFORE UPDATE ON contact_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER contact_revision_no_delete BEFORE DELETE ON contact_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER contact_subject_fixed BEFORE INSERT ON contact_revisions
WHEN NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM contact_revisions first
  WHERE first.record_id = NEW.record_id AND first.revision = 1
    AND json_extract(first.snapshot_json, '$.owner.type') IS json_extract(NEW.snapshot_json, '$.owner.type')
    AND json_extract(first.snapshot_json, '$.owner.person_id') IS json_extract(NEW.snapshot_json, '$.owner.person_id')
    AND json_extract(first.snapshot_json, '$.owner.affiliation_id') IS json_extract(NEW.snapshot_json, '$.owner.affiliation_id')
    AND json_extract(first.snapshot_json, '$.owner.organization_id') IS json_extract(NEW.snapshot_json, '$.owner.organization_id')
    AND json_extract(first.snapshot_json, '$.owner.department_id') IS json_extract(NEW.snapshot_json, '$.owner.department_id')
    AND json_extract(first.snapshot_json, '$.channel.type') IS json_extract(NEW.snapshot_json, '$.channel.type')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:contact_subject_fixed'); END;
--> statement-breakpoint
CREATE TRIGGER contact_final BEFORE INSERT ON contact_revisions
WHEN EXISTS (
  SELECT 1 FROM contact_revisions
  WHERE record_id = NEW.record_id AND json_extract(snapshot_json, '$.status') = 'voided'
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:contact_voided'); END;
--> statement-breakpoint
CREATE TRIGGER contact_marketing_retained BEFORE INSERT ON contact_revisions
WHEN NEW.revision > 1 AND EXISTS (
  SELECT 1 FROM contact_revisions previous
  WHERE previous.record_id = NEW.record_id AND previous.revision = NEW.revision - 1
    AND (
      (json_type(previous.snapshot_json, '$.marketing_email.consent') = 'object' AND (
        json_type(NEW.snapshot_json, '$.marketing_email.consent') IS NOT 'object'
        OR json_extract(NEW.snapshot_json, '$.marketing_email.consent.on') < json_extract(previous.snapshot_json, '$.marketing_email.consent.on')
      ))
      OR (json_type(previous.snapshot_json, '$.marketing_email.refusal') = 'object' AND (
        json_type(NEW.snapshot_json, '$.marketing_email.refusal') IS NOT 'object'
        OR json_extract(NEW.snapshot_json, '$.marketing_email.refusal.on') < json_extract(previous.snapshot_json, '$.marketing_email.refusal.on')
      ))
    )
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:contact_marketing_record_removed'); END;
--> statement-breakpoint
CREATE INDEX counterparty_subject ON counterparty_catalog_revisions(json_extract(snapshot_json, '$.subject.id'));
--> statement-breakpoint
CREATE TRIGGER counterparty_subject_required BEFORE INSERT ON counterparty_catalog_revisions
WHEN json_extract(NEW.snapshot_json, '$.subject.type') IS NOT 'organization' AND json_extract(NEW.snapshot_json, '$.subject.type') IS NOT 'person'
  OR typeof(json_extract(NEW.snapshot_json, '$.subject.id')) != 'text'
  OR length(json_extract(NEW.snapshot_json, '$.subject.id')) != 36
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:counterparty_subject_required'); END;
--> statement-breakpoint
CREATE TRIGGER counterparty_subject_fixed BEFORE INSERT ON counterparty_catalog_revisions
WHEN EXISTS (
  SELECT 1 FROM counterparty_catalog_revisions previous
  WHERE previous.record_id = NEW.record_id
    AND json_type(previous.snapshot_json, '$.subject') = 'object'
    AND (
      json_extract(previous.snapshot_json, '$.subject.type') IS NOT json_extract(NEW.snapshot_json, '$.subject.type')
      OR json_extract(previous.snapshot_json, '$.subject.id') IS NOT json_extract(NEW.snapshot_json, '$.subject.id')
    )
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:counterparty_subject_fixed'); END;
--> statement-breakpoint
CREATE TRIGGER counterparty_subject_once BEFORE INSERT ON counterparty_catalog_revisions
WHEN EXISTS (
  SELECT 1 FROM counterparty_catalog_revisions other
  WHERE other.record_id != NEW.record_id
    AND json_extract(other.snapshot_json, '$.subject.id') = json_extract(NEW.snapshot_json, '$.subject.id')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:counterparty_subject_taken'); END;
--> statement-breakpoint
-- 取引先ごとに、主体として組織（区分が個人なら人物）を写す。識別子は取引先と同じにし、既に同じ識別子の記録があれば新しく作る。
CREATE TABLE migration_0046_counterparty_subjects (
  counterparty_id TEXT PRIMARY KEY,
  subject_type TEXT NOT NULL,
  subject_id TEXT NOT NULL UNIQUE,
  actor_account_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  snapshot_json TEXT NOT NULL
);
--> statement-breakpoint
INSERT INTO migration_0046_counterparty_subjects
SELECT c.record_id,
  CASE WHEN json_extract(c.snapshot_json, '$.party_type') = 'individual' THEN 'person' ELSE 'organization' END,
  CASE
    WHEN EXISTS (SELECT 1 FROM organization_revisions o WHERE o.record_id = c.record_id)
      OR EXISTS (SELECT 1 FROM person_revisions p WHERE p.record_id = c.record_id)
    THEN lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', 1 + (random() & 3), 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))
    ELSE c.record_id
  END,
  c.actor_account_id, c.revision, c.snapshot_json
FROM counterparty_catalog_revisions c
WHERE c.revision = (SELECT max(v.revision) FROM counterparty_catalog_revisions v WHERE v.record_id = c.record_id)
  AND json_type(c.snapshot_json, '$.subject') IS NULL;
--> statement-breakpoint
INSERT INTO organization_revisions (record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json)
SELECT s.subject_id, 1, s.actor_account_id, 'migration:0046', s.subject_id, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
  json_object(
    'id', s.subject_id,
    'expected_revision', 0,
    'name', json_extract(s.snapshot_json, '$.name'),
    'aliases', json((SELECT json_group_array(DISTINCT alias.value) FROM json_each(s.snapshot_json, '$.aliases') alias)),
    'corporate_number', NULL,
    'status', json_extract(s.snapshot_json, '$.status'),
    'reason', '取引先の記録から写した'
  )
FROM migration_0046_counterparty_subjects s WHERE s.subject_type = 'organization';
--> statement-breakpoint
INSERT INTO person_revisions (record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json)
SELECT s.subject_id, 1, s.actor_account_id, 'migration:0046', s.subject_id, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
  json_object(
    'id', s.subject_id,
    'expected_revision', 0,
    'name', json_extract(s.snapshot_json, '$.name'),
    'kana', NULL,
    'status', json_extract(s.snapshot_json, '$.status'),
    'reason', '取引先の記録から写した'
  )
FROM migration_0046_counterparty_subjects s WHERE s.subject_type = 'person';
--> statement-breakpoint
INSERT INTO counterparty_catalog_revisions (record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json)
SELECT s.counterparty_id, s.revision + 1, s.actor_account_id, 'migration:0046',
  lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', 1 + (random() & 3), 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6))),
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
  json_set(s.snapshot_json,
    '$.expected_revision', s.revision,
    '$.subject', json_object('type', s.subject_type, 'id', s.subject_id),
    '$.reason', '主体の組織か人物を指す')
FROM migration_0046_counterparty_subjects s;
--> statement-breakpoint
-- 旧来の担当者の最新の版ごとに人物を一人写す。識別子は担当者と同じにし、既に同じ識別子の人物があれば新しく作る。氏名やメールアドレスで統合しない。
CREATE TABLE migration_0046_contacts (
  contact_id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL UNIQUE,
  actor_account_id TEXT NOT NULL,
  snapshot_json TEXT NOT NULL
);
--> statement-breakpoint
INSERT INTO migration_0046_contacts
SELECT c.record_id,
  CASE
    WHEN EXISTS (SELECT 1 FROM person_revisions p WHERE p.record_id = c.record_id)
    THEN lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', 1 + (random() & 3), 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))
    ELSE c.record_id
  END,
  c.actor_account_id, c.snapshot_json
FROM contact_catalog_revisions c
WHERE c.revision = (SELECT max(v.revision) FROM contact_catalog_revisions v WHERE v.record_id = c.record_id);
--> statement-breakpoint
INSERT INTO person_revisions (record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json)
SELECT m.person_id, 1, m.actor_account_id, 'migration:0046', m.person_id, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
  json_object(
    'id', m.person_id,
    'expected_revision', 0,
    'name', json_extract(m.snapshot_json, '$.name'),
    'kana', NULL,
    'status', json_extract(m.snapshot_json, '$.status'),
    'reason', '担当者の記録から写した'
  )
FROM migration_0046_contacts m;
--> statement-breakpoint
-- 担当者のメールアドレスと電話番号は、人物を持ち主とする業務の連絡先に一件ずつ写す。どの所属のものかは推測しない。
CREATE TABLE migration_0046_channels (
  id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL,
  actor_account_id TEXT NOT NULL,
  channel_json TEXT NOT NULL
);
--> statement-breakpoint
INSERT INTO migration_0046_channels
SELECT lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', 1 + (random() & 3), 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6))),
  m.person_id, m.actor_account_id, json_object('type', 'email', 'address', json_extract(m.snapshot_json, '$.email'))
FROM migration_0046_contacts m WHERE json_type(m.snapshot_json, '$.email') = 'text'
UNION ALL
SELECT lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', 1 + (random() & 3), 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6))),
  m.person_id, m.actor_account_id, json_object('type', 'phone', 'number', json_extract(m.snapshot_json, '$.phone'))
FROM migration_0046_contacts m WHERE json_type(m.snapshot_json, '$.phone') = 'text';
--> statement-breakpoint
INSERT INTO contact_revisions (record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json)
SELECT ch.id, 1, ch.actor_account_id, 'migration:0046', ch.id, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
  json_object(
    'id', ch.id,
    'expected_revision', 0,
    'owner', json_object('type', 'person', 'person_id', ch.person_id),
    'channel', json(ch.channel_json),
    'purpose', 'work',
    'valid_from', NULL,
    'valid_until', NULL,
    'marketing_email', NULL,
    'status', 'active',
    'reason', '担当者の記録から写した'
  )
FROM migration_0046_channels ch;
--> statement-breakpoint
-- 担当者の所属のうち、主体が組織の取引先を指すものを、その組織への所属に写す。旧来の終了日は終了日を含むので、翌日を終了日にする。
CREATE TABLE migration_0046_affiliations (
  id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL,
  organization_id TEXT NOT NULL,
  title TEXT,
  starts_on TEXT NOT NULL,
  ends_on TEXT,
  actor_account_id TEXT NOT NULL
);
--> statement-breakpoint
INSERT INTO migration_0046_affiliations
SELECT lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-' || substr('89ab', 1 + (random() & 3), 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6))),
  m.person_id, s.subject_id,
  json_extract(a.value, '$.title'),
  json_extract(a.value, '$.starts_on'),
  CASE WHEN json_type(a.value, '$.ends_on') = 'text' THEN date(json_extract(a.value, '$.ends_on'), '+1 day') END,
  m.actor_account_id
FROM migration_0046_contacts m
JOIN json_each(m.snapshot_json, '$.affiliations') a
JOIN migration_0046_counterparty_subjects s
  ON s.counterparty_id = json_extract(a.value, '$.customer_id') AND s.subject_type = 'organization';
--> statement-breakpoint
INSERT INTO affiliation_revisions (record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json)
SELECT f.id, 1, f.actor_account_id, 'migration:0046', f.id, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
  json_object(
    'id', f.id,
    'expected_revision', 0,
    'person_id', f.person_id,
    'organization_id', f.organization_id,
    'department_id', NULL,
    'title', f.title,
    'starts_on', f.starts_on,
    'ends_on', f.ends_on,
    'ending', json(CASE WHEN f.ends_on IS NULL THEN 'null' ELSE '{"type":"unknown"}' END),
    'status', 'active',
    'reason', '担当者の記録から写した'
  )
FROM migration_0046_affiliations f;
--> statement-breakpoint
DROP TABLE migration_0046_affiliations;
--> statement-breakpoint
DROP TABLE migration_0046_channels;
--> statement-breakpoint
DROP TABLE migration_0046_contacts;
--> statement-breakpoint
DROP TABLE migration_0046_counterparty_subjects;
--> statement-breakpoint
CREATE TRIGGER contact_catalog_retired BEFORE INSERT ON contact_catalog_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retired'); END;
--> statement-breakpoint
-- 旧来の担当者を読めたロールに、写した人物、組織、所属を読む権限を、書けたロールに人物と所属を書く権限を足す。取引先を書けたロールには、組織を指せるよう組織を読む権限を足す。
INSERT OR IGNORE INTO system_iam_role_permissions (role_id, permission_key)
SELECT contact.role_id, permission.value FROM system_iam_role_permissions contact
JOIN system_iam_role_permissions party ON party.role_id = contact.role_id AND party.permission_key = 'counterparty:read'
CROSS JOIN json_each('["person:read","organization:read","affiliation:read"]') permission
WHERE contact.permission_key = 'contact:read';
--> statement-breakpoint
INSERT OR IGNORE INTO system_iam_role_permissions (role_id, permission_key)
SELECT contact.role_id, permission.value FROM system_iam_role_permissions contact
JOIN system_iam_role_permissions reader ON reader.role_id = contact.role_id AND reader.permission_key = 'contact:read'
JOIN system_iam_role_permissions party ON party.role_id = contact.role_id AND party.permission_key = 'counterparty:read'
CROSS JOIN json_each('["person:write","affiliation:write"]') permission
WHERE contact.permission_key = 'contact:write';
--> statement-breakpoint
INSERT OR IGNORE INTO system_iam_role_permissions (role_id, permission_key)
SELECT party.role_id, 'organization:read' FROM system_iam_role_permissions party
WHERE party.permission_key = 'counterparty:write';
--> statement-breakpoint
INSERT OR IGNORE INTO system_iam_role_permissions (role_id, permission_key)
SELECT role.id, permission.value FROM system_iam_roles role
CROSS JOIN json_each('["affiliation:read","affiliation:write","affiliation:note:read","affiliation:note:write"]') permission
WHERE role.key = 'company:root';

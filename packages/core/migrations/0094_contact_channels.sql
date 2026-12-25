-- 連絡先に、FAXの番号、住所の都道府県と市区町村、電話を断られた記録を置けるようにする。前の版はそのまま読める。住所は、
-- 都道府県か市区町村だけでも置けるようにし、行の数の上限を外す。電話を断られた記録は、宣伝のメールの同意と拒否と同じく、
-- 後の版で消さず、日を前に戻さず、持つ連絡先を消さない。手段の種類と形は表の CHECK が決めていて後から変えられないので、
-- 版の表を作り直して行を写し、索引とtriggerを作り直す。変えるtriggerは contact_revision_no_delete、足すtriggerは
-- contact_call_refusal_retained だけ。
CREATE TABLE contact_revisions_next (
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
  CHECK (json_type(snapshot_json, '$.reason') IS NULL OR (typeof(json_extract(snapshot_json, '$.reason')) = 'text' AND length(json_extract(snapshot_json, '$.reason')) BETWEEN 1 AND 3000)),
  CHECK (
    (json_extract(snapshot_json, '$.owner.type') = 'person' AND length(json_extract(snapshot_json, '$.owner.person_id')) = 36)
    OR (json_extract(snapshot_json, '$.owner.type') = 'affiliation' AND length(json_extract(snapshot_json, '$.owner.affiliation_id')) = 36)
    OR (json_extract(snapshot_json, '$.owner.type') = 'organization' AND length(json_extract(snapshot_json, '$.owner.organization_id')) = 36)
    OR (json_extract(snapshot_json, '$.owner.type') = 'department' AND length(json_extract(snapshot_json, '$.owner.organization_id')) = 36 AND length(json_extract(snapshot_json, '$.owner.department_id')) = 36)
  ),
  CHECK (
    (json_extract(snapshot_json, '$.channel.type') = 'email' AND typeof(json_extract(snapshot_json, '$.channel.address')) = 'text' AND length(json_extract(snapshot_json, '$.channel.address')) BETWEEN 3 AND 254 AND instr(json_extract(snapshot_json, '$.channel.address'), '@') > 1)
    OR (json_extract(snapshot_json, '$.channel.type') IN ('phone', 'fax') AND typeof(json_extract(snapshot_json, '$.channel.number')) = 'text' AND length(json_extract(snapshot_json, '$.channel.number')) BETWEEN 1 AND 50)
    OR (json_extract(snapshot_json, '$.channel.type') = 'address' AND json_type(snapshot_json, '$.channel.lines') IS 'array'
      AND coalesce(json_type(snapshot_json, '$.channel.region'), 'null') IN ('null', 'text')
      AND coalesce(json_type(snapshot_json, '$.channel.city'), 'null') IN ('null', 'text')
      AND (json_array_length(snapshot_json, '$.channel.lines') > 0 OR json_type(snapshot_json, '$.channel.region') IS 'text' OR json_type(snapshot_json, '$.channel.city') IS 'text'))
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
  CHECK (coalesce(json_type(snapshot_json, '$.call_refusal'), 'null') = 'null' OR (
    json_extract(snapshot_json, '$.channel.type') = 'phone'
    AND typeof(json_extract(snapshot_json, '$.call_refusal.on')) = 'text'
    AND json_extract(snapshot_json, '$.call_refusal.on') GLOB '[12][0-9][0-9][0-9]-[01][0-9]-[0-3][0-9]'
    AND coalesce(json_type(snapshot_json, '$.call_refusal.note'), '') IN ('null', 'text')
  )),
  CHECK (json_extract(snapshot_json, '$.status') IN ('active', 'voided'))
);
--> statement-breakpoint
INSERT INTO contact_revisions_next (record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json) SELECT record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json FROM contact_revisions;
--> statement-breakpoint
DROP TABLE contact_revisions;
--> statement-breakpoint
ALTER TABLE contact_revisions_next RENAME TO contact_revisions;
--> statement-breakpoint
CREATE INDEX contact_owner_person ON contact_revisions(json_extract(snapshot_json, '$.owner.person_id'));
--> statement-breakpoint
CREATE INDEX contact_owner_organization ON contact_revisions(json_extract(snapshot_json, '$.owner.organization_id'));
--> statement-breakpoint
CREATE INDEX contact_owner_affiliation ON contact_revisions(json_extract(snapshot_json, '$.owner.affiliation_id'));
--> statement-breakpoint
CREATE INDEX contact_owner_department ON contact_revisions(json_extract(snapshot_json, '$.owner.department_id'));
--> statement-breakpoint
-- メールアドレスと番号の完全一致で引く。アドレスは小文字にし、番号は区切りの記号を除いて比べる。
CREATE INDEX contact_value ON contact_revisions(coalesce(lower(json_extract(snapshot_json, '$.channel.address')), replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(json_extract(snapshot_json, '$.channel.number'), ' ', ''), '-', ''), '(', ''), ')', ''), '+', ''), '.', ''), '/', ''), 'ー', ''), '‐', ''), '−', '')));
--> statement-breakpoint
CREATE TRIGGER contact_revision_append BEFORE INSERT ON contact_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM contact_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER contact_revision_no_update BEFORE UPDATE ON contact_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER contact_revision_no_delete BEFORE DELETE ON contact_revisions
WHEN json_type(OLD.snapshot_json, '$.marketing_email.consent') = 'object'
  OR json_type(OLD.snapshot_json, '$.marketing_email.refusal') = 'object'
  OR json_type(OLD.snapshot_json, '$.call_refusal') = 'object'
BEGIN SELECT raise(ABORT, 'catalog_revision_retained:contact_consent_retained'); END;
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
CREATE TRIGGER contact_call_refusal_retained BEFORE INSERT ON contact_revisions
WHEN NEW.revision > 1 AND EXISTS (
  SELECT 1 FROM contact_revisions previous
  WHERE previous.record_id = NEW.record_id AND previous.revision = NEW.revision - 1
    AND json_type(previous.snapshot_json, '$.call_refusal') = 'object' AND (
      json_type(NEW.snapshot_json, '$.call_refusal') IS NOT 'object'
      OR json_extract(NEW.snapshot_json, '$.call_refusal.on') < json_extract(previous.snapshot_json, '$.call_refusal.on')
    )
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:contact_call_refusal_removed'); END;

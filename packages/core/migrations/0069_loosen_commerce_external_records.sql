-- 営業活動、商談、営業目標と確度と見込みの写し、社外の人物と組織と部署とメモ、所属と役割とメモ、連絡先、取引先を、
-- 低い危険度の記録として訂正と削除をできるようにする。版の上書きは引き続き拒否する。消したことは監査イベントに残す。
-- 同じ所有者の記録が指している間は、ここのtriggerが削除を拒否する。他の所有者からの参照は、削除と同じバッチの検査が
-- 確かめる。
DROP TRIGGER activity_catalog_no_delete;
--> statement-breakpoint
DROP TRIGGER opportunity_catalog_no_delete;
--> statement-breakpoint
-- 目標は、見込みの写しが指している間は消さない。目標を消す操作は、同じバッチで先に写しを消す。
DROP TRIGGER target_no_delete;
--> statement-breakpoint
CREATE TRIGGER target_no_delete BEFORE DELETE ON target_revisions
WHEN EXISTS (
  SELECT 1 FROM target_snapshot_revisions snapshot
  WHERE json_extract(snapshot.snapshot_json, '$.target_id') = OLD.record_id
)
BEGIN SELECT raise(ABORT, 'catalog_revision_retained:target_referenced'); END;
--> statement-breakpoint
DROP TRIGGER target_snapshot_no_delete;
--> statement-breakpoint
DROP TRIGGER target_probability_no_delete;
--> statement-breakpoint
CREATE TRIGGER target_probability_no_delete BEFORE DELETE ON target_probability_revisions
WHEN EXISTS (
  SELECT 1 FROM target_snapshot_revisions snapshot
  WHERE json_extract(snapshot.snapshot_json, '$.outlook.probability.id') = OLD.record_id
)
BEGIN SELECT raise(ABORT, 'catalog_revision_retained:target_probability_referenced'); END;
--> statement-breakpoint
-- 人物は、メモが指している間は消さない。消した版の外部リンクの写しと登録の受付は、版と一緒に消す。
DROP TRIGGER person_revision_no_delete;
--> statement-breakpoint
CREATE TRIGGER person_revision_no_delete BEFORE DELETE ON person_revisions
WHEN EXISTS (
  SELECT 1 FROM person_note_revisions note
  WHERE json_extract(note.snapshot_json, '$.person_id') = OLD.record_id
)
BEGIN SELECT raise(ABORT, 'catalog_revision_retained:person_referenced'); END;
--> statement-breakpoint
DROP TRIGGER person_registration_receipt_no_delete;
--> statement-breakpoint
CREATE TRIGGER person_registration_receipt_no_delete BEFORE DELETE ON person_registration_receipts
WHEN EXISTS (
  SELECT 1 FROM person_revisions saved
  WHERE saved.record_id = OLD.person_id AND saved.revision = OLD.revision
)
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER person_revision_deleted AFTER DELETE ON person_revisions
BEGIN
  DELETE FROM person_links WHERE person_id = OLD.record_id AND revision = OLD.revision;
  DELETE FROM person_registration_receipts WHERE person_id = OLD.record_id AND revision = OLD.revision;
END;
--> statement-breakpoint
DROP TRIGGER person_note_revision_no_delete;
--> statement-breakpoint
-- 組織は、部署とメモが指している間は消さない。消した版の外部リンクの写しと登録の受付は、版と一緒に消す。
DROP TRIGGER organization_revision_no_delete;
--> statement-breakpoint
CREATE TRIGGER organization_revision_no_delete BEFORE DELETE ON organization_revisions
WHEN EXISTS (
  SELECT 1 FROM organization_department_revisions department
  WHERE json_extract(department.snapshot_json, '$.organization_id') = OLD.record_id
) OR EXISTS (
  SELECT 1 FROM organization_note_revisions note
  WHERE json_extract(note.snapshot_json, '$.organization_id') = OLD.record_id
)
BEGIN SELECT raise(ABORT, 'catalog_revision_retained:organization_referenced'); END;
--> statement-breakpoint
DROP TRIGGER organization_registration_receipt_no_delete;
--> statement-breakpoint
CREATE TRIGGER organization_registration_receipt_no_delete BEFORE DELETE ON organization_registration_receipts
WHEN EXISTS (
  SELECT 1 FROM organization_revisions saved
  WHERE saved.record_id = OLD.organization_id AND saved.revision = OLD.revision
)
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER organization_revision_deleted AFTER DELETE ON organization_revisions
BEGIN
  DELETE FROM organization_links WHERE organization_id = OLD.record_id AND revision = OLD.revision;
  DELETE FROM organization_registration_receipts WHERE organization_id = OLD.record_id AND revision = OLD.revision;
END;
--> statement-breakpoint
-- 部署は、別の部署のどの版かが親か統合先として指すか、メモが指している間は消さない。
DROP TRIGGER organization_department_revision_no_delete;
--> statement-breakpoint
CREATE TRIGGER organization_department_revision_no_delete BEFORE DELETE ON organization_department_revisions
WHEN EXISTS (
  SELECT 1 FROM organization_department_revisions other, json_each(other.snapshot_json, '$.periods') period
  WHERE other.record_id IS NOT OLD.record_id AND json_extract(period.value, '$.parent_id') = OLD.record_id
) OR EXISTS (
  SELECT 1 FROM organization_department_revisions other
  WHERE other.record_id IS NOT OLD.record_id AND json_extract(other.snapshot_json, '$.ending.into_id') = OLD.record_id
) OR EXISTS (
  SELECT 1 FROM organization_note_revisions note
  WHERE json_extract(note.snapshot_json, '$.department_id') = OLD.record_id
)
BEGIN SELECT raise(ABORT, 'catalog_revision_retained:department_referenced'); END;
--> statement-breakpoint
DROP TRIGGER organization_note_revision_no_delete;
--> statement-breakpoint
-- 所属は、役割とメモが指すか、別の所属のどの版かが異動先として指している間は消さない。期間の重なりの拒否は残す。
DROP TRIGGER affiliation_revision_no_delete;
--> statement-breakpoint
CREATE TRIGGER affiliation_revision_no_delete BEFORE DELETE ON affiliation_revisions
WHEN EXISTS (
  SELECT 1 FROM affiliation_role_revisions role
  WHERE json_extract(role.snapshot_json, '$.affiliation_id') = OLD.record_id
) OR EXISTS (
  SELECT 1 FROM affiliation_note_revisions note
  WHERE json_extract(note.snapshot_json, '$.affiliation_id') = OLD.record_id
) OR EXISTS (
  SELECT 1 FROM affiliation_revisions other
  WHERE other.record_id IS NOT OLD.record_id AND json_extract(other.snapshot_json, '$.ending.next_id') = OLD.record_id
)
BEGIN SELECT raise(ABORT, 'catalog_revision_retained:affiliation_referenced'); END;
--> statement-breakpoint
DROP TRIGGER affiliation_role_revision_no_delete;
--> statement-breakpoint
DROP TRIGGER affiliation_note_revision_no_delete;
--> statement-breakpoint
-- 連絡先は、宣伝のメールの同意か拒否を記録した版があれば消さない。同意と拒否は後の版でも消せないので、最新の版に
-- 残っている。同意の証拠を残すため、連絡先は取消（voided）にして残す。
DROP TRIGGER contact_revision_no_delete;
--> statement-breakpoint
CREATE TRIGGER contact_revision_no_delete BEFORE DELETE ON contact_revisions
WHEN json_type(OLD.snapshot_json, '$.marketing_email.consent') = 'object'
  OR json_type(OLD.snapshot_json, '$.marketing_email.refusal') = 'object'
BEGIN SELECT raise(ABORT, 'catalog_revision_retained:contact_consent_retained'); END;
--> statement-breakpoint
DROP TRIGGER counterparty_catalog_no_delete;
--> statement-breakpoint
-- 理由を省いた版を置けるように、人物、組織、部署、所属、連絡先とメモと役割の版の表を、理由のCHECKを緩めて作り直す。
-- 外部リンクの写しと登録の受付はこれらの版を外部キーで指すので、先に退避して消し、版の表の後に作り直して戻す。
-- 作り直す表と、それを読むtriggerは先に消し、全ての表を作り直した後に同じ定義で作り直す。
DROP TRIGGER organization_revision_append;
--> statement-breakpoint
DROP TRIGGER organization_revision_no_update;
--> statement-breakpoint
DROP TRIGGER organization_department_revision_append;
--> statement-breakpoint
DROP TRIGGER organization_department_revision_no_update;
--> statement-breakpoint
DROP TRIGGER organization_department_subject_fixed;
--> statement-breakpoint
DROP TRIGGER organization_department_organization_known;
--> statement-breakpoint
DROP TRIGGER organization_department_periods;
--> statement-breakpoint
DROP TRIGGER organization_department_same_organization;
--> statement-breakpoint
DROP TRIGGER organization_note_revision_append;
--> statement-breakpoint
DROP TRIGGER organization_note_revision_no_update;
--> statement-breakpoint
DROP TRIGGER organization_note_subject_fixed;
--> statement-breakpoint
DROP TRIGGER organization_note_final;
--> statement-breakpoint
DROP TRIGGER organization_note_subject_known;
--> statement-breakpoint
DROP TRIGGER person_revision_append;
--> statement-breakpoint
DROP TRIGGER person_revision_no_update;
--> statement-breakpoint
DROP TRIGGER person_note_revision_append;
--> statement-breakpoint
DROP TRIGGER person_note_revision_no_update;
--> statement-breakpoint
DROP TRIGGER person_note_subject_fixed;
--> statement-breakpoint
DROP TRIGGER person_note_final;
--> statement-breakpoint
DROP TRIGGER person_note_subject_known;
--> statement-breakpoint
DROP TRIGGER affiliation_revision_append;
--> statement-breakpoint
DROP TRIGGER affiliation_revision_no_update;
--> statement-breakpoint
DROP TRIGGER affiliation_subject_fixed;
--> statement-breakpoint
DROP TRIGGER affiliation_final;
--> statement-breakpoint
DROP TRIGGER affiliation_no_overlap;
--> statement-breakpoint
DROP TRIGGER affiliation_transfer_target;
--> statement-breakpoint
DROP TRIGGER affiliation_role_revision_append;
--> statement-breakpoint
DROP TRIGGER affiliation_role_revision_no_update;
--> statement-breakpoint
DROP TRIGGER affiliation_role_subject_fixed;
--> statement-breakpoint
DROP TRIGGER affiliation_role_final;
--> statement-breakpoint
DROP TRIGGER affiliation_role_subject_known;
--> statement-breakpoint
DROP TRIGGER affiliation_role_once;
--> statement-breakpoint
DROP TRIGGER affiliation_note_revision_append;
--> statement-breakpoint
DROP TRIGGER affiliation_note_revision_no_update;
--> statement-breakpoint
DROP TRIGGER affiliation_note_subject_fixed;
--> statement-breakpoint
DROP TRIGGER affiliation_note_final;
--> statement-breakpoint
DROP TRIGGER affiliation_note_subject_known;
--> statement-breakpoint
DROP TRIGGER contact_revision_append;
--> statement-breakpoint
DROP TRIGGER contact_revision_no_update;
--> statement-breakpoint
DROP TRIGGER contact_subject_fixed;
--> statement-breakpoint
DROP TRIGGER contact_final;
--> statement-breakpoint
DROP TRIGGER contact_marketing_retained;
--> statement-breakpoint
DROP TRIGGER organization_links_latest_only;
--> statement-breakpoint
DROP TRIGGER organization_links_no_update;
--> statement-breakpoint
DROP TRIGGER organization_links_keep_latest;
--> statement-breakpoint
DROP TRIGGER organization_revision_links;
--> statement-breakpoint
DROP TRIGGER organization_revision_link_taken;
--> statement-breakpoint
DROP TRIGGER organization_revision_follow_links;
--> statement-breakpoint
DROP TRIGGER organization_registration_receipt_no_update;
--> statement-breakpoint
DROP TRIGGER person_links_latest_only;
--> statement-breakpoint
DROP TRIGGER person_links_no_update;
--> statement-breakpoint
DROP TRIGGER person_links_keep_latest;
--> statement-breakpoint
DROP TRIGGER person_revision_links;
--> statement-breakpoint
DROP TRIGGER person_revision_link_taken;
--> statement-breakpoint
DROP TRIGGER person_revision_follow_links;
--> statement-breakpoint
DROP TRIGGER person_registration_receipt_no_update;
--> statement-breakpoint
DROP TRIGGER person_revision_no_delete;
--> statement-breakpoint
DROP TRIGGER person_registration_receipt_no_delete;
--> statement-breakpoint
DROP TRIGGER person_revision_deleted;
--> statement-breakpoint
DROP TRIGGER organization_revision_no_delete;
--> statement-breakpoint
DROP TRIGGER organization_registration_receipt_no_delete;
--> statement-breakpoint
DROP TRIGGER organization_revision_deleted;
--> statement-breakpoint
DROP TRIGGER organization_department_revision_no_delete;
--> statement-breakpoint
DROP TRIGGER affiliation_revision_no_delete;
--> statement-breakpoint
DROP TRIGGER contact_revision_no_delete;
--> statement-breakpoint
CREATE TABLE _loosen_stage_person_links AS SELECT * FROM person_links;
--> statement-breakpoint
CREATE TABLE _loosen_stage_person_registration_receipts AS SELECT * FROM person_registration_receipts;
--> statement-breakpoint
CREATE TABLE _loosen_stage_organization_links AS SELECT * FROM organization_links;
--> statement-breakpoint
CREATE TABLE _loosen_stage_organization_registration_receipts AS SELECT * FROM organization_registration_receipts;
--> statement-breakpoint
DROP TABLE person_links;
--> statement-breakpoint
DROP TABLE person_registration_receipts;
--> statement-breakpoint
DROP TABLE organization_links;
--> statement-breakpoint
DROP TABLE organization_registration_receipts;
--> statement-breakpoint
CREATE TABLE person_revisions_next (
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
  CHECK (typeof(json_extract(snapshot_json, '$.name')) = 'text' AND length(json_extract(snapshot_json, '$.name')) BETWEEN 1 AND 200),
  CHECK (json_type(snapshot_json, '$.kana') = 'null' OR (typeof(json_extract(snapshot_json, '$.kana')) = 'text' AND length(json_extract(snapshot_json, '$.kana')) BETWEEN 1 AND 200)),
  CHECK (json_extract(snapshot_json, '$.status') IN ('active', 'inactive'))
);
--> statement-breakpoint
INSERT INTO person_revisions_next SELECT * FROM person_revisions;
--> statement-breakpoint
DROP TABLE person_revisions;
--> statement-breakpoint
ALTER TABLE person_revisions_next RENAME TO person_revisions;
--> statement-breakpoint
CREATE TABLE person_note_revisions_next (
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
  CHECK (typeof(json_extract(snapshot_json, '$.person_id')) = 'text' AND length(json_extract(snapshot_json, '$.person_id')) = 36),
  CHECK (typeof(json_extract(snapshot_json, '$.body')) = 'text' AND length(json_extract(snapshot_json, '$.body')) BETWEEN 1 AND 10000),
  CHECK (json_extract(snapshot_json, '$.status') IN ('active', 'retracted'))
);
--> statement-breakpoint
INSERT INTO person_note_revisions_next SELECT * FROM person_note_revisions;
--> statement-breakpoint
DROP TABLE person_note_revisions;
--> statement-breakpoint
ALTER TABLE person_note_revisions_next RENAME TO person_note_revisions;
--> statement-breakpoint
CREATE INDEX person_note_person ON person_note_revisions(json_extract(snapshot_json, '$.person_id'));
--> statement-breakpoint
CREATE TABLE organization_revisions_next (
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
  CHECK (typeof(json_extract(snapshot_json, '$.name')) = 'text' AND length(json_extract(snapshot_json, '$.name')) BETWEEN 1 AND 200),
  CHECK (json_type(snapshot_json, '$.aliases') = 'array' AND json_array_length(snapshot_json, '$.aliases') <= 20),
  CHECK (json_type(snapshot_json, '$.corporate_number') = 'null' OR (typeof(json_extract(snapshot_json, '$.corporate_number')) = 'text' AND length(json_extract(snapshot_json, '$.corporate_number')) = 13 AND json_extract(snapshot_json, '$.corporate_number') NOT GLOB '*[^0-9]*' AND json_extract(snapshot_json, '$.corporate_number') NOT GLOB '0*')),
  CHECK (json_extract(snapshot_json, '$.status') IN ('active', 'inactive'))
);
--> statement-breakpoint
INSERT INTO organization_revisions_next SELECT * FROM organization_revisions;
--> statement-breakpoint
DROP TABLE organization_revisions;
--> statement-breakpoint
ALTER TABLE organization_revisions_next RENAME TO organization_revisions;
--> statement-breakpoint
CREATE INDEX organization_corporate_number ON organization_revisions(json_extract(snapshot_json, '$.corporate_number'));
--> statement-breakpoint
CREATE TABLE organization_department_revisions_next (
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
  CHECK (typeof(json_extract(snapshot_json, '$.organization_id')) = 'text' AND length(json_extract(snapshot_json, '$.organization_id')) = 36),
  CHECK (json_type(snapshot_json, '$.periods') = 'array' AND json_array_length(snapshot_json, '$.periods') BETWEEN 1 AND 100),
  CHECK (json_type(snapshot_json, '$.ending') = 'null' OR json_extract(snapshot_json, '$.ending.type') = 'closed' OR (json_extract(snapshot_json, '$.ending.type') = 'merged' AND typeof(json_extract(snapshot_json, '$.ending.into_id')) = 'text' AND json_extract(snapshot_json, '$.ending.into_id') IS NOT record_id))
);
--> statement-breakpoint
INSERT INTO organization_department_revisions_next SELECT * FROM organization_department_revisions;
--> statement-breakpoint
DROP TABLE organization_department_revisions;
--> statement-breakpoint
ALTER TABLE organization_department_revisions_next RENAME TO organization_department_revisions;
--> statement-breakpoint
CREATE INDEX organization_department_organization ON organization_department_revisions(json_extract(snapshot_json, '$.organization_id'));
--> statement-breakpoint
CREATE TABLE organization_note_revisions_next (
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
  CHECK (typeof(json_extract(snapshot_json, '$.organization_id')) = 'text' AND length(json_extract(snapshot_json, '$.organization_id')) = 36),
  CHECK (json_type(snapshot_json, '$.department_id') = 'null' OR (typeof(json_extract(snapshot_json, '$.department_id')) = 'text' AND length(json_extract(snapshot_json, '$.department_id')) = 36)),
  CHECK (typeof(json_extract(snapshot_json, '$.body')) = 'text' AND length(json_extract(snapshot_json, '$.body')) BETWEEN 1 AND 10000),
  CHECK (json_extract(snapshot_json, '$.status') IN ('active', 'retracted'))
);
--> statement-breakpoint
INSERT INTO organization_note_revisions_next SELECT * FROM organization_note_revisions;
--> statement-breakpoint
DROP TABLE organization_note_revisions;
--> statement-breakpoint
ALTER TABLE organization_note_revisions_next RENAME TO organization_note_revisions;
--> statement-breakpoint
CREATE INDEX organization_note_organization ON organization_note_revisions(json_extract(snapshot_json, '$.organization_id'));
--> statement-breakpoint
CREATE TABLE affiliation_revisions_next (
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
INSERT INTO affiliation_revisions_next SELECT * FROM affiliation_revisions;
--> statement-breakpoint
DROP TABLE affiliation_revisions;
--> statement-breakpoint
ALTER TABLE affiliation_revisions_next RENAME TO affiliation_revisions;
--> statement-breakpoint
CREATE INDEX affiliation_person ON affiliation_revisions(json_extract(snapshot_json, '$.person_id'));
--> statement-breakpoint
CREATE INDEX affiliation_organization ON affiliation_revisions(json_extract(snapshot_json, '$.organization_id'));
--> statement-breakpoint
CREATE TABLE affiliation_role_revisions_next (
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
  CHECK (typeof(json_extract(snapshot_json, '$.affiliation_id')) = 'text' AND length(json_extract(snapshot_json, '$.affiliation_id')) = 36),
  CHECK (json_extract(snapshot_json, '$.role') IN ('drafter', 'approver', 'influencer', 'user')),
  CHECK (json_extract(snapshot_json, '$.evidence') IN ('business_card', 'self_reported', 'inferred', 'meeting', 'document', 'other')),
  CHECK (json_extract(snapshot_json, '$.checked_on') GLOB '[12][0-9][0-9][0-9]-[01][0-9]-[0-3][0-9]'),
  CHECK (json_extract(snapshot_json, '$.status') IN ('active', 'retracted'))
);
--> statement-breakpoint
INSERT INTO affiliation_role_revisions_next SELECT * FROM affiliation_role_revisions;
--> statement-breakpoint
DROP TABLE affiliation_role_revisions;
--> statement-breakpoint
ALTER TABLE affiliation_role_revisions_next RENAME TO affiliation_role_revisions;
--> statement-breakpoint
CREATE INDEX affiliation_role_affiliation ON affiliation_role_revisions(json_extract(snapshot_json, '$.affiliation_id'));
--> statement-breakpoint
CREATE TABLE affiliation_note_revisions_next (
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
  CHECK (typeof(json_extract(snapshot_json, '$.affiliation_id')) = 'text' AND length(json_extract(snapshot_json, '$.affiliation_id')) = 36),
  CHECK (typeof(json_extract(snapshot_json, '$.body')) = 'text' AND length(json_extract(snapshot_json, '$.body')) BETWEEN 1 AND 10000),
  CHECK (json_extract(snapshot_json, '$.status') IN ('active', 'retracted'))
);
--> statement-breakpoint
INSERT INTO affiliation_note_revisions_next SELECT * FROM affiliation_note_revisions;
--> statement-breakpoint
DROP TABLE affiliation_note_revisions;
--> statement-breakpoint
ALTER TABLE affiliation_note_revisions_next RENAME TO affiliation_note_revisions;
--> statement-breakpoint
CREATE INDEX affiliation_note_affiliation ON affiliation_note_revisions(json_extract(snapshot_json, '$.affiliation_id'));
--> statement-breakpoint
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
INSERT INTO contact_revisions_next SELECT * FROM contact_revisions;
--> statement-breakpoint
DROP TABLE contact_revisions;
--> statement-breakpoint
ALTER TABLE contact_revisions_next RENAME TO contact_revisions;
--> statement-breakpoint
CREATE INDEX contact_owner_person ON contact_revisions(json_extract(snapshot_json, '$.owner.person_id'));
--> statement-breakpoint
CREATE INDEX contact_owner_organization ON contact_revisions(json_extract(snapshot_json, '$.owner.organization_id'));
--> statement-breakpoint
CREATE TABLE person_links (
  kind TEXT NOT NULL CHECK (length(kind) BETWEEN 1 AND 64 AND kind NOT GLOB '*[^a-z0-9-]*' AND kind NOT GLOB '-*' AND kind NOT GLOB '*-' AND kind NOT GLOB '*--*'),
  external_id TEXT NOT NULL CHECK (length(external_id) BETWEEN 1 AND 500 AND external_id = trim(external_id) AND (kind != 'email' OR external_id = lower(external_id))),
  person_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  PRIMARY KEY (kind, external_id),
  FOREIGN KEY (person_id, revision) REFERENCES person_revisions(record_id, revision)
);
--> statement-breakpoint
CREATE INDEX person_links_person ON person_links(person_id);
--> statement-breakpoint
INSERT INTO person_links SELECT * FROM _loosen_stage_person_links;
--> statement-breakpoint
DROP TABLE _loosen_stage_person_links;
--> statement-breakpoint
CREATE TABLE person_registration_receipts (
  actor_account_id TEXT NOT NULL REFERENCES system_accounts(id) ON DELETE RESTRICT,
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) = 36),
  request_digest TEXT NOT NULL CHECK (length(request_digest) = 64),
  person_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('created', 'updated', 'unchanged')),
  request_id TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  PRIMARY KEY (actor_account_id, idempotency_key),
  FOREIGN KEY (person_id, revision) REFERENCES person_revisions(record_id, revision),
  CHECK ((outcome = 'created') = (revision = 1) OR outcome = 'unchanged')
);
--> statement-breakpoint
INSERT INTO person_registration_receipts SELECT * FROM _loosen_stage_person_registration_receipts;
--> statement-breakpoint
DROP TABLE _loosen_stage_person_registration_receipts;
--> statement-breakpoint
CREATE TABLE organization_links (
  kind TEXT NOT NULL CHECK (length(kind) BETWEEN 1 AND 64 AND kind NOT GLOB '*[^a-z0-9-]*' AND kind NOT GLOB '-*' AND kind NOT GLOB '*-' AND kind NOT GLOB '*--*'),
  external_id TEXT NOT NULL CHECK (length(external_id) BETWEEN 1 AND 500 AND external_id = trim(external_id) AND (kind != 'email' OR external_id = lower(external_id))),
  organization_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  PRIMARY KEY (kind, external_id),
  FOREIGN KEY (organization_id, revision) REFERENCES organization_revisions(record_id, revision)
);
--> statement-breakpoint
CREATE INDEX organization_links_organization ON organization_links(organization_id);
--> statement-breakpoint
INSERT INTO organization_links SELECT * FROM _loosen_stage_organization_links;
--> statement-breakpoint
DROP TABLE _loosen_stage_organization_links;
--> statement-breakpoint
CREATE TABLE organization_registration_receipts (
  actor_account_id TEXT NOT NULL REFERENCES system_accounts(id) ON DELETE RESTRICT,
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) = 36),
  request_digest TEXT NOT NULL CHECK (length(request_digest) = 64),
  organization_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('created', 'updated', 'unchanged')),
  request_id TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  PRIMARY KEY (actor_account_id, idempotency_key),
  FOREIGN KEY (organization_id, revision) REFERENCES organization_revisions(record_id, revision),
  CHECK ((outcome = 'created') = (revision = 1) OR outcome = 'unchanged')
);
--> statement-breakpoint
INSERT INTO organization_registration_receipts SELECT * FROM _loosen_stage_organization_registration_receipts;
--> statement-breakpoint
DROP TABLE _loosen_stage_organization_registration_receipts;
--> statement-breakpoint
CREATE TRIGGER organization_revision_append BEFORE INSERT ON organization_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM organization_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER organization_revision_no_update BEFORE UPDATE ON organization_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER organization_department_revision_append BEFORE INSERT ON organization_department_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM organization_department_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER organization_department_revision_no_update BEFORE UPDATE ON organization_department_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER organization_department_subject_fixed BEFORE INSERT ON organization_department_revisions
WHEN NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM organization_department_revisions first
  WHERE first.record_id = NEW.record_id AND first.revision = 1
    AND json_extract(first.snapshot_json, '$.organization_id') IS json_extract(NEW.snapshot_json, '$.organization_id')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:department_organization_fixed'); END;
--> statement-breakpoint
CREATE TRIGGER organization_department_organization_known BEFORE INSERT ON organization_department_revisions
WHEN NOT EXISTS (
  SELECT 1 FROM organization_revisions WHERE record_id = json_extract(NEW.snapshot_json, '$.organization_id')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:organization_not_found'); END;
--> statement-breakpoint
CREATE TRIGGER organization_department_periods BEFORE INSERT ON organization_department_revisions
WHEN EXISTS (
  SELECT 1 FROM json_each(NEW.snapshot_json, '$.periods') period
  WHERE typeof(json_extract(period.value, '$.name')) != 'text'
    OR length(json_extract(period.value, '$.name')) NOT BETWEEN 1 AND 200
    OR json_extract(period.value, '$.starts_on') NOT GLOB '[12][0-9][0-9][0-9]-[01][0-9]-[0-3][0-9]'
    OR (json_type(period.value, '$.ends_on') != 'null' AND (
      json_extract(period.value, '$.ends_on') NOT GLOB '[12][0-9][0-9][0-9]-[01][0-9]-[0-3][0-9]'
      OR json_extract(period.value, '$.ends_on') <= json_extract(period.value, '$.starts_on')
    ))
    OR (json_type(period.value, '$.ends_on') = 'null' AND CAST(period.key AS INTEGER) != json_array_length(NEW.snapshot_json, '$.periods') - 1)
    OR (CAST(period.key AS INTEGER) > 0 AND json_extract(period.value, '$.starts_on') IS NOT json_extract(NEW.snapshot_json, '$.periods[' || (CAST(period.key AS INTEGER) - 1) || '].ends_on'))
    OR json_extract(period.value, '$.parent_id') IS NEW.record_id
) OR (json_type(NEW.snapshot_json, '$.ending') = 'null') != (json_type(NEW.snapshot_json, '$.periods[#-1].ends_on') = 'null')
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:department_periods'); END;
--> statement-breakpoint
CREATE TRIGGER organization_department_same_organization BEFORE INSERT ON organization_department_revisions
WHEN EXISTS (
  SELECT 1 FROM (
    SELECT json_extract(period.value, '$.parent_id') AS department_ref
    FROM json_each(NEW.snapshot_json, '$.periods') period
    WHERE json_type(period.value, '$.parent_id') = 'text'
    UNION ALL
    SELECT json_extract(NEW.snapshot_json, '$.ending.into_id')
    WHERE json_extract(NEW.snapshot_json, '$.ending.type') = 'merged'
  ) linked
  WHERE NOT EXISTS (
    SELECT 1 FROM organization_department_revisions other
    WHERE other.record_id = linked.department_ref AND other.revision = 1
      AND json_extract(other.snapshot_json, '$.organization_id') IS json_extract(NEW.snapshot_json, '$.organization_id')
  )
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:department_parent_outside_organization'); END;
--> statement-breakpoint
CREATE TRIGGER organization_note_revision_append BEFORE INSERT ON organization_note_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM organization_note_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER organization_note_revision_no_update BEFORE UPDATE ON organization_note_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER organization_note_subject_fixed BEFORE INSERT ON organization_note_revisions
WHEN NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM organization_note_revisions first
  WHERE first.record_id = NEW.record_id AND first.revision = 1
    AND json_extract(first.snapshot_json, '$.organization_id') IS json_extract(NEW.snapshot_json, '$.organization_id')
    AND json_extract(first.snapshot_json, '$.department_id') IS json_extract(NEW.snapshot_json, '$.department_id')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:organization_note_subject_fixed'); END;
--> statement-breakpoint
CREATE TRIGGER organization_note_final BEFORE INSERT ON organization_note_revisions
WHEN EXISTS (
  SELECT 1 FROM organization_note_revisions
  WHERE record_id = NEW.record_id AND json_extract(snapshot_json, '$.status') = 'retracted'
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:organization_note_retracted'); END;
--> statement-breakpoint
CREATE TRIGGER organization_note_subject_known BEFORE INSERT ON organization_note_revisions
WHEN NOT EXISTS (
  SELECT 1 FROM organization_revisions WHERE record_id = json_extract(NEW.snapshot_json, '$.organization_id')
) OR (
  json_type(NEW.snapshot_json, '$.department_id') = 'text' AND NOT EXISTS (
    SELECT 1 FROM organization_department_revisions department
    WHERE department.record_id = json_extract(NEW.snapshot_json, '$.department_id') AND department.revision = 1
      AND json_extract(department.snapshot_json, '$.organization_id') IS json_extract(NEW.snapshot_json, '$.organization_id')
  )
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:organization_note_subject_unknown'); END;
--> statement-breakpoint
CREATE TRIGGER person_revision_append BEFORE INSERT ON person_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM person_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER person_revision_no_update BEFORE UPDATE ON person_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER person_note_revision_append BEFORE INSERT ON person_note_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM person_note_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER person_note_revision_no_update BEFORE UPDATE ON person_note_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER person_note_subject_fixed BEFORE INSERT ON person_note_revisions
WHEN NEW.revision > 1 AND NOT EXISTS (
  SELECT 1 FROM person_note_revisions first
  WHERE first.record_id = NEW.record_id AND first.revision = 1
    AND json_extract(first.snapshot_json, '$.person_id') IS json_extract(NEW.snapshot_json, '$.person_id')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:person_note_subject_fixed'); END;
--> statement-breakpoint
CREATE TRIGGER person_note_final BEFORE INSERT ON person_note_revisions
WHEN EXISTS (
  SELECT 1 FROM person_note_revisions
  WHERE record_id = NEW.record_id AND json_extract(snapshot_json, '$.status') = 'retracted'
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:person_note_retracted'); END;
--> statement-breakpoint
CREATE TRIGGER person_note_subject_known BEFORE INSERT ON person_note_revisions
WHEN NOT EXISTS (
  SELECT 1 FROM person_revisions WHERE record_id = json_extract(NEW.snapshot_json, '$.person_id')
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:person_note_subject_unknown'); END;
--> statement-breakpoint
CREATE TRIGGER affiliation_revision_append BEFORE INSERT ON affiliation_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM affiliation_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER affiliation_revision_no_update BEFORE UPDATE ON affiliation_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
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
CREATE TRIGGER affiliation_role_revision_append BEFORE INSERT ON affiliation_role_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM affiliation_role_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER affiliation_role_revision_no_update BEFORE UPDATE ON affiliation_role_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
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
CREATE TRIGGER affiliation_note_revision_append BEFORE INSERT ON affiliation_note_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM affiliation_note_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER affiliation_note_revision_no_update BEFORE UPDATE ON affiliation_note_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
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
CREATE TRIGGER contact_revision_append BEFORE INSERT ON contact_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM contact_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER contact_revision_no_update BEFORE UPDATE ON contact_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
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
CREATE TRIGGER organization_links_latest_only BEFORE INSERT ON organization_links
WHEN NEW.revision IS NOT (SELECT max(revision) FROM organization_revisions WHERE record_id = NEW.organization_id)
  OR NOT EXISTS (
    SELECT 1 FROM organization_revisions saved, json_each(saved.snapshot_json, '$.links') link
    WHERE saved.record_id = NEW.organization_id AND saved.revision = NEW.revision
      AND json_extract(link.value, '$.kind') IS NEW.kind AND json_extract(link.value, '$.id') IS NEW.external_id
  )
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:organization_link_not_latest'); END;
--> statement-breakpoint
CREATE TRIGGER organization_links_no_update BEFORE UPDATE ON organization_links
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER organization_links_keep_latest BEFORE DELETE ON organization_links
WHEN OLD.revision = (SELECT max(revision) FROM organization_revisions WHERE record_id = OLD.organization_id)
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER organization_revision_links BEFORE INSERT ON organization_revisions
WHEN json_type(NEW.snapshot_json, '$.links') IS NOT NULL AND (
  json_type(NEW.snapshot_json, '$.links') != 'array'
  OR json_array_length(NEW.snapshot_json, '$.links') > 50
  OR EXISTS (
    SELECT 1 FROM json_each(NEW.snapshot_json, '$.links') link
    WHERE json_type(link.value) != 'object' OR typeof(json_extract(link.value, '$.kind')) != 'text' OR typeof(json_extract(link.value, '$.id')) != 'text'
  )
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:organization_links'); END;
--> statement-breakpoint
CREATE TRIGGER organization_revision_link_taken BEFORE INSERT ON organization_revisions
WHEN EXISTS (
  SELECT 1 FROM json_each(NEW.snapshot_json, '$.links') link
  JOIN organization_links held ON held.kind = json_extract(link.value, '$.kind') AND held.external_id = json_extract(link.value, '$.id')
  WHERE held.organization_id != NEW.record_id
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:organization_link_taken'); END;
--> statement-breakpoint
CREATE TRIGGER organization_revision_follow_links AFTER INSERT ON organization_revisions
BEGIN
  DELETE FROM organization_links WHERE organization_id = NEW.record_id;
  INSERT INTO organization_links (kind, external_id, organization_id, revision)
    SELECT json_extract(link.value, '$.kind'), json_extract(link.value, '$.id'), NEW.record_id, NEW.revision
    FROM json_each(NEW.snapshot_json, '$.links') link;
END;
--> statement-breakpoint
CREATE TRIGGER organization_registration_receipt_no_update BEFORE UPDATE ON organization_registration_receipts
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER person_links_latest_only BEFORE INSERT ON person_links
WHEN NEW.revision IS NOT (SELECT max(revision) FROM person_revisions WHERE record_id = NEW.person_id)
  OR NOT EXISTS (
    SELECT 1 FROM person_revisions saved, json_each(saved.snapshot_json, '$.links') link
    WHERE saved.record_id = NEW.person_id AND saved.revision = NEW.revision
      AND json_extract(link.value, '$.kind') IS NEW.kind AND json_extract(link.value, '$.id') IS NEW.external_id
  )
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:person_link_not_latest'); END;
--> statement-breakpoint
CREATE TRIGGER person_links_no_update BEFORE UPDATE ON person_links
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER person_links_keep_latest BEFORE DELETE ON person_links
WHEN OLD.revision = (SELECT max(revision) FROM person_revisions WHERE record_id = OLD.person_id)
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER person_revision_links BEFORE INSERT ON person_revisions
WHEN json_type(NEW.snapshot_json, '$.links') IS NOT NULL AND (
  json_type(NEW.snapshot_json, '$.links') != 'array'
  OR json_array_length(NEW.snapshot_json, '$.links') > 50
  OR EXISTS (
    SELECT 1 FROM json_each(NEW.snapshot_json, '$.links') link
    WHERE json_type(link.value) != 'object' OR typeof(json_extract(link.value, '$.kind')) != 'text' OR typeof(json_extract(link.value, '$.id')) != 'text'
  )
) OR (json_type(NEW.snapshot_json, '$.aliases') IS NOT NULL AND (
  json_type(NEW.snapshot_json, '$.aliases') != 'array'
  OR json_array_length(NEW.snapshot_json, '$.aliases') > 20
  OR EXISTS (
    SELECT 1 FROM json_each(NEW.snapshot_json, '$.aliases') alias
    WHERE alias.type != 'text' OR length(alias.value) NOT BETWEEN 1 AND 200
  )
))
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:person_links'); END;
--> statement-breakpoint
CREATE TRIGGER person_revision_link_taken BEFORE INSERT ON person_revisions
WHEN EXISTS (
  SELECT 1 FROM json_each(NEW.snapshot_json, '$.links') link
  JOIN person_links held ON held.kind = json_extract(link.value, '$.kind') AND held.external_id = json_extract(link.value, '$.id')
  WHERE held.person_id != NEW.record_id
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:person_link_taken'); END;
--> statement-breakpoint
CREATE TRIGGER person_revision_follow_links AFTER INSERT ON person_revisions
BEGIN
  DELETE FROM person_links WHERE person_id = NEW.record_id;
  INSERT INTO person_links (kind, external_id, person_id, revision)
    SELECT json_extract(link.value, '$.kind'), json_extract(link.value, '$.id'), NEW.record_id, NEW.revision
    FROM json_each(NEW.snapshot_json, '$.links') link;
END;
--> statement-breakpoint
CREATE TRIGGER person_registration_receipt_no_update BEFORE UPDATE ON person_registration_receipts
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER person_revision_no_delete BEFORE DELETE ON person_revisions
WHEN EXISTS (
  SELECT 1 FROM person_note_revisions note
  WHERE json_extract(note.snapshot_json, '$.person_id') = OLD.record_id
)
BEGIN SELECT raise(ABORT, 'catalog_revision_retained:person_referenced'); END;
--> statement-breakpoint
CREATE TRIGGER person_registration_receipt_no_delete BEFORE DELETE ON person_registration_receipts
WHEN EXISTS (
  SELECT 1 FROM person_revisions saved
  WHERE saved.record_id = OLD.person_id AND saved.revision = OLD.revision
)
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER person_revision_deleted AFTER DELETE ON person_revisions
BEGIN
  DELETE FROM person_links WHERE person_id = OLD.record_id AND revision = OLD.revision;
  DELETE FROM person_registration_receipts WHERE person_id = OLD.record_id AND revision = OLD.revision;
END;
--> statement-breakpoint
CREATE TRIGGER organization_revision_no_delete BEFORE DELETE ON organization_revisions
WHEN EXISTS (
  SELECT 1 FROM organization_department_revisions department
  WHERE json_extract(department.snapshot_json, '$.organization_id') = OLD.record_id
) OR EXISTS (
  SELECT 1 FROM organization_note_revisions note
  WHERE json_extract(note.snapshot_json, '$.organization_id') = OLD.record_id
)
BEGIN SELECT raise(ABORT, 'catalog_revision_retained:organization_referenced'); END;
--> statement-breakpoint
CREATE TRIGGER organization_registration_receipt_no_delete BEFORE DELETE ON organization_registration_receipts
WHEN EXISTS (
  SELECT 1 FROM organization_revisions saved
  WHERE saved.record_id = OLD.organization_id AND saved.revision = OLD.revision
)
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TRIGGER organization_revision_deleted AFTER DELETE ON organization_revisions
BEGIN
  DELETE FROM organization_links WHERE organization_id = OLD.record_id AND revision = OLD.revision;
  DELETE FROM organization_registration_receipts WHERE organization_id = OLD.record_id AND revision = OLD.revision;
END;
--> statement-breakpoint
CREATE TRIGGER organization_department_revision_no_delete BEFORE DELETE ON organization_department_revisions
WHEN EXISTS (
  SELECT 1 FROM organization_department_revisions other, json_each(other.snapshot_json, '$.periods') period
  WHERE other.record_id IS NOT OLD.record_id AND json_extract(period.value, '$.parent_id') = OLD.record_id
) OR EXISTS (
  SELECT 1 FROM organization_department_revisions other
  WHERE other.record_id IS NOT OLD.record_id AND json_extract(other.snapshot_json, '$.ending.into_id') = OLD.record_id
) OR EXISTS (
  SELECT 1 FROM organization_note_revisions note
  WHERE json_extract(note.snapshot_json, '$.department_id') = OLD.record_id
)
BEGIN SELECT raise(ABORT, 'catalog_revision_retained:department_referenced'); END;
--> statement-breakpoint
CREATE TRIGGER affiliation_revision_no_delete BEFORE DELETE ON affiliation_revisions
WHEN EXISTS (
  SELECT 1 FROM affiliation_role_revisions role
  WHERE json_extract(role.snapshot_json, '$.affiliation_id') = OLD.record_id
) OR EXISTS (
  SELECT 1 FROM affiliation_note_revisions note
  WHERE json_extract(note.snapshot_json, '$.affiliation_id') = OLD.record_id
) OR EXISTS (
  SELECT 1 FROM affiliation_revisions other
  WHERE other.record_id IS NOT OLD.record_id AND json_extract(other.snapshot_json, '$.ending.next_id') = OLD.record_id
)
BEGIN SELECT raise(ABORT, 'catalog_revision_retained:affiliation_referenced'); END;
--> statement-breakpoint
CREATE TRIGGER contact_revision_no_delete BEFORE DELETE ON contact_revisions
WHEN json_type(OLD.snapshot_json, '$.marketing_email.consent') = 'object'
  OR json_type(OLD.snapshot_json, '$.marketing_email.refusal') = 'object'
BEGIN SELECT raise(ABORT, 'catalog_revision_retained:contact_consent_retained'); END;

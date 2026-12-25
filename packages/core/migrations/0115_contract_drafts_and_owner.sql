-- 契約の台帳に、締結前の版と担当の従業員を足す。最初の版を締結に限っていたCHECKは後から変えられないので、表を消して作り直し、
-- 行を戻してから索引とtriggerを作り直す。これまでの版は、担当が決まっていないものとして全て残す。担当の項目の無い版は、
-- 読めないまま残り、後から直すこともできないので断る。
CREATE TABLE _stage_contract_catalog_revisions AS SELECT * FROM contract_catalog_revisions ORDER BY rowid;
--> statement-breakpoint
DROP TABLE contract_catalog_revisions;
--> statement-breakpoint
CREATE TABLE contract_catalog_revisions (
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
  CHECK (json_extract(snapshot_json, '$.status') IN ('draft', 'active', 'terminated', 'voided')),
  CHECK ((json_extract(snapshot_json, '$.status') = 'draft') = (json_extract(snapshot_json, '$.change.type') = 'drafted')),
  CHECK (revision > 1 OR json_extract(snapshot_json, '$.change.type') IN ('drafted', 'concluded')),
  CHECK (coalesce(json_type(snapshot_json, '$.owner_employee_id'), '') IN ('null', 'text'))
);
--> statement-breakpoint
INSERT INTO contract_catalog_revisions (record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json)
SELECT record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, json_insert(snapshot_json, '$.owner_employee_id', NULL)
FROM _stage_contract_catalog_revisions ORDER BY rowid;
--> statement-breakpoint
DROP TABLE _stage_contract_catalog_revisions;
--> statement-breakpoint
CREATE TRIGGER contract_catalog_append BEFORE INSERT ON contract_catalog_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM contract_catalog_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER contract_catalog_counterparty_fixed BEFORE INSERT ON contract_catalog_revisions
WHEN NEW.revision > 1 AND json_extract(NEW.snapshot_json, '$.counterparty_id') IS NOT (
  SELECT json_extract(snapshot_json, '$.counterparty_id') FROM contract_catalog_revisions
  WHERE record_id = NEW.record_id AND revision = 1
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:contract_counterparty_fixed'); END;
--> statement-breakpoint
-- 締結は一度だけにする。締結前に戻す版と、二度目の締結を断る。
CREATE TRIGGER contract_catalog_concluded_once BEFORE INSERT ON contract_catalog_revisions
WHEN NEW.revision > 1 AND json_extract(NEW.snapshot_json, '$.change.type') IN ('drafted', 'concluded') AND (
  SELECT json_extract(snapshot_json, '$.status') FROM contract_catalog_revisions
  WHERE record_id = NEW.record_id AND revision = NEW.revision - 1
) IS NOT 'draft'
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:contract_already_concluded'); END;
--> statement-breakpoint
CREATE TRIGGER contract_catalog_voided_final BEFORE INSERT ON contract_catalog_revisions
WHEN EXISTS (
  SELECT 1 FROM contract_catalog_revisions
  WHERE record_id = NEW.record_id AND json_extract(snapshot_json, '$.status') = 'voided'
)
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict:contract_voided'); END;
--> statement-breakpoint
CREATE TRIGGER contract_catalog_no_update BEFORE UPDATE ON contract_catalog_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER contract_catalog_no_delete BEFORE DELETE ON contract_catalog_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE INDEX contract_deadline ON contract_catalog_revisions(json_extract(snapshot_json, '$.deadline_on'));
--> statement-breakpoint
CREATE INDEX contract_status ON contract_catalog_revisions(json_extract(snapshot_json, '$.status'), record_id);
--> statement-breakpoint
CREATE INDEX contract_owner ON contract_catalog_revisions(json_extract(snapshot_json, '$.owner_employee_id'), record_id);

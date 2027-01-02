-- 従業員ごとの回収確認。退職の対象を雇用の版と期間で区別し、再雇用でも前回の履歴を消さない。
CREATE TABLE employee_recovery_revisions (
  record_id TEXT NOT NULL CHECK(length(record_id) BETWEEN 1 AND 128),
  revision INTEGER NOT NULL CHECK(revision>0),
  actor_account_id TEXT NOT NULL REFERENCES system_accounts(id) ON DELETE RESTRICT,
  request_id TEXT NOT NULL,
  idempotency_key TEXT NOT NULL CHECK(length(idempotency_key)=36),
  recorded_at TEXT NOT NULL,
  snapshot_json TEXT NOT NULL CHECK(json_valid(snapshot_json)),
  PRIMARY KEY(record_id, revision),
  UNIQUE(actor_account_id, idempotency_key),
  CHECK(json_extract(snapshot_json,'$.id') IS record_id),
  CHECK(json_extract(snapshot_json,'$.expected_revision') IS revision-1),
  CHECK(json_type(snapshot_json,'$.target.employment_id') IS 'text'),
  CHECK(json_type(snapshot_json,'$.target.employment_revision') IS 'integer'),
  CHECK(json_type(snapshot_json,'$.target.ends_on') IS 'text'),
  CHECK(json_type(snapshot_json,'$.owner_employee_id') IS 'text'),
  CHECK(json_type(snapshot_json,'$.checks.external_access') IS 'object'),
  CHECK(json_type(snapshot_json,'$.checks.property') IS 'object'),
  CHECK(json_type(snapshot_json,'$.checks.handover') IS 'object'),
  CHECK(json_type(snapshot_json,'$.checks.other') IS 'object')
);
--> statement-breakpoint
CREATE TRIGGER employee_recovery_append BEFORE INSERT ON employee_recovery_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM employee_recovery_revisions WHERE record_id=NEW.record_id),0)+1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER employee_recovery_no_update BEFORE UPDATE ON employee_recovery_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER employee_recovery_no_delete BEFORE DELETE ON employee_recovery_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;

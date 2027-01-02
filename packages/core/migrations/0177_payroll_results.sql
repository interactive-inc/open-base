-- 外の仕組みが計算した給与の結果の版を足す。合計の照合はドメインが確かめ、ここでは版の形と、消さないことを守る。
CREATE TABLE payroll_result_revisions (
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
  CHECK (json_extract(snapshot_json, '$.expected_revision') IS revision - 1)
);
--> statement-breakpoint
CREATE INDEX payroll_result_employee ON payroll_result_revisions(json_extract(snapshot_json, '$.employee_id'));
--> statement-breakpoint
CREATE INDEX payroll_result_paid_on ON payroll_result_revisions(json_extract(snapshot_json, '$.paid_on'));
--> statement-breakpoint
CREATE TRIGGER payroll_result_revision_append BEFORE INSERT ON payroll_result_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM payroll_result_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER payroll_result_revision_no_update BEFORE UPDATE ON payroll_result_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER payroll_result_revision_no_delete BEFORE DELETE ON payroll_result_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
-- 新しい業務の権限を、初期の管理者のロールに付ける。root は managed で後から変更できないため、ほかの業務と同じく直接含める。
INSERT OR IGNORE INTO system_iam_role_permissions (role_id, permission_key)
SELECT role.id, permission.value FROM system_iam_roles role
CROSS JOIN json_each('["payroll:read","payroll:read_own","payroll:write"]') permission
WHERE role.key = 'company:root';

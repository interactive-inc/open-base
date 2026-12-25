-- 請求の予定の版を足す。回の変え方と総額はドメインが確かめ、ここでは版の形と、消さないこと、同じ元の記録の予定が一つであることを守る。
CREATE TABLE billing_plan_revisions (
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
-- 同じ受注、案件、契約の予定を一つにする。元の記録は最初の版から変わらない。元の記録の無い予定は、いくつでも置ける。
CREATE UNIQUE INDEX billing_plan_basis_once ON billing_plan_revisions(
  json_extract(snapshot_json, '$.basis.id'),
  json_extract(snapshot_json, '$.basis.type')
) WHERE revision = 1;
--> statement-breakpoint
-- 予定を、相手の取引先から引く。
CREATE INDEX billing_plan_counterparty ON billing_plan_revisions(json_extract(snapshot_json, '$.counterparty.id'));
--> statement-breakpoint
CREATE TRIGGER billing_plan_revision_append BEFORE INSERT ON billing_plan_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM billing_plan_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER billing_plan_revision_no_update BEFORE UPDATE ON billing_plan_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER billing_plan_revision_no_delete BEFORE DELETE ON billing_plan_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
-- 新しい業務の権限を、初期の管理者のロールに付ける。root は managed で後から変更できないため、ほかの業務と同じく直接含める。
INSERT OR IGNORE INTO system_iam_role_permissions (role_id, permission_key)
SELECT role.id, permission.value FROM system_iam_roles role
CROSS JOIN json_each('["billing:read","billing:write"]') permission
WHERE role.key = 'company:root';

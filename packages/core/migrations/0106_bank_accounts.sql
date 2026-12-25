-- 取引先の口座の版を足す。番号の形や同じ口座の重なりはドメインが確かめ、ここでは版の形だけを守る。
CREATE TABLE bank_account_revisions (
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
-- 口座を、持ち主の取引先から引く。
CREATE INDEX bank_account_counterparty ON bank_account_revisions(json_extract(snapshot_json, '$.counterparty_id'));
--> statement-breakpoint
CREATE TRIGGER bank_account_revision_append BEFORE INSERT ON bank_account_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM bank_account_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER bank_account_revision_no_update BEFORE UPDATE ON bank_account_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
-- 新しい業務の権限を、初期の管理者のロールに付ける。root は managed で後から変更できないため、ほかの業務と同じく直接含める。
INSERT OR IGNORE INTO system_iam_role_permissions (role_id, permission_key)
SELECT role.id, permission.value FROM system_iam_roles role
CROSS JOIN json_each('["bank_account:read","bank_account:write"]') permission
WHERE role.key = 'company:root';

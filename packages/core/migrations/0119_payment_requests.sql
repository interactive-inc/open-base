-- 支払依頼の版を足す。状態の移り変わりと承認はドメインが確かめ、ここでは版の形と、消さないことを守る。口座の番号は写さず、口座の版を指す。
CREATE TABLE payment_request_revisions (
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
-- 一か月に払う依頼を、期日の順に読む。
CREATE INDEX payment_request_due ON payment_request_revisions(json_extract(snapshot_json, '$.due_on'));
--> statement-breakpoint
-- 依頼を、相手の取引先から引く。同じ購買を指す依頼も、この索引で相手を絞って探す。
CREATE INDEX payment_request_counterparty ON payment_request_revisions(json_extract(snapshot_json, '$.payee.counterparty.id'));
--> statement-breakpoint
-- 口座を消す前に、その口座を指す依頼を引く。
CREATE INDEX payment_request_bank_account ON payment_request_revisions(json_extract(snapshot_json, '$.bank_account.id'));
--> statement-breakpoint
CREATE TRIGGER payment_request_revision_append BEFORE INSERT ON payment_request_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM payment_request_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER payment_request_revision_no_update BEFORE UPDATE ON payment_request_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER payment_request_revision_no_delete BEFORE DELETE ON payment_request_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
-- 新しい業務の権限を、初期の管理者のロールに付ける。root は managed で後から変更できないため、ほかの業務と同じく直接含める。
INSERT OR IGNORE INTO system_iam_role_permissions (role_id, permission_key)
SELECT role.id, permission.value FROM system_iam_roles role
CROSS JOIN json_each('["payment_request:read","payment_request:request","payment_request:write"]') permission
WHERE role.key = 'company:root';

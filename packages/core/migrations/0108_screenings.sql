-- 取引前の確認の版を足す。状態の移り変わりはドメインが確かめ、ここでは版の形と、結果の付いた記録を消さないことを守る。
CREATE TABLE screening_revisions (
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
-- 確認を、相手の組織か人物から引く。
CREATE INDEX screening_subject ON screening_revisions(json_extract(snapshot_json, '$.subject.id'));
--> statement-breakpoint
CREATE TRIGGER screening_revision_append BEFORE INSERT ON screening_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM screening_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER screening_revision_no_update BEFORE UPDATE ON screening_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
-- 結果を一度でも付けた記録は、確かめたことの証拠として残す。
CREATE TRIGGER screening_result_no_delete BEFORE DELETE ON screening_revisions
WHEN EXISTS (
  SELECT 1 FROM screening_revisions completed
  WHERE completed.record_id = OLD.record_id AND json_extract(completed.snapshot_json, '$.status') = 'completed'
)
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
-- 新しい業務の権限を、初期の管理者のロールに付ける。root は managed で後から変更できないため、ほかの業務と同じく直接含める。
INSERT OR IGNORE INTO system_iam_role_permissions (role_id, permission_key)
SELECT role.id, permission.value FROM system_iam_roles role
CROSS JOIN json_each('["screening:read","screening:request","screening:write"]') permission
WHERE role.key = 'company:root';

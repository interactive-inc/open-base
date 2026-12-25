-- 署名の記録の版を足す。状態の移り変わりと、送った後に変えない項目はドメインが確かめ、ここでは版の形と、消さないこと、外の書類を
-- 一つの記録だけが持つことを守る。
CREATE TABLE signature_revisions (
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
-- 外の書類の ID で引く一覧と、重なりの確かめに使う。
CREATE INDEX signature_external_document ON signature_revisions(json_extract(snapshot_json, '$.external_document.id'), record_id);
--> statement-breakpoint
-- 指す先の商談、見積、契約、購買から引く。
CREATE INDEX signature_subject ON signature_revisions(json_extract(snapshot_json, '$.subject.id'));
--> statement-breakpoint
CREATE TRIGGER signature_revision_append BEFORE INSERT ON signature_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM signature_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
-- ID は同じ記録の後の版にも書くので、一意索引では守れない。
CREATE TRIGGER signature_external_document_unique BEFORE INSERT ON signature_revisions
WHEN EXISTS (
  SELECT 1 FROM signature_revisions other
  WHERE json_extract(other.snapshot_json, '$.external_document.id') = json_extract(NEW.snapshot_json, '$.external_document.id')
    AND other.record_id != NEW.record_id
)
BEGIN SELECT raise(ABORT, 'signature_external_document_taken'); END;
--> statement-breakpoint
CREATE TRIGGER signature_revision_no_update BEFORE UPDATE ON signature_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER signature_revision_no_delete BEFORE DELETE ON signature_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
-- 新しい業務の権限を、初期の管理者のロールに付ける。root は managed で後から変更できないため、ほかの業務と同じく直接含める。
INSERT OR IGNORE INTO system_iam_role_permissions (role_id, permission_key)
SELECT role.id, permission.value FROM system_iam_roles role
CROSS JOIN json_each('["signature:read","signature:write"]') permission
WHERE role.key = 'company:root';

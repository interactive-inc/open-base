-- まだ取引の話になっていない相手（リード）の版と、記録ごとに最新の版を一行で持つ表を足す。最新の版の表は版の表の
-- triggerだけが書き、版は戻らない。会社名と氏名の有無、対象外の理由、断られた記録の保持などの決まりはドメインが
-- 確かめ、ここでは版の形だけを守る。
CREATE TABLE lead_revisions (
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
CREATE TABLE lead_heads (
  record_id TEXT PRIMARY KEY NOT NULL,
  revision INTEGER NOT NULL CHECK (revision > 0),
  FOREIGN KEY (record_id, revision) REFERENCES lead_revisions(record_id, revision)
);
--> statement-breakpoint
-- 次に当たる相手を、担当と状態、状態だけ、都道府県、業種、経路で選ぶ。記録の識別子を最後に持つので、並べ直さずに続きを読める。
CREATE INDEX lead_owner ON lead_revisions(json_extract(snapshot_json, '$.owner_employee_id'), json_extract(snapshot_json, '$.status'), record_id);
--> statement-breakpoint
CREATE INDEX lead_status ON lead_revisions(json_extract(snapshot_json, '$.status'), record_id);
--> statement-breakpoint
CREATE INDEX lead_region ON lead_revisions(json_extract(snapshot_json, '$.address.region'), record_id);
--> statement-breakpoint
CREATE INDEX lead_industry ON lead_revisions(json_extract(snapshot_json, '$.industry'), record_id);
--> statement-breakpoint
CREATE INDEX lead_source ON lead_revisions(json_extract(snapshot_json, '$.source'), record_id);
--> statement-breakpoint
CREATE INDEX lead_organization ON lead_revisions(json_extract(snapshot_json, '$.organization_id')) WHERE json_extract(snapshot_json, '$.organization_id') IS NOT NULL;
--> statement-breakpoint
-- 重複の印を付けるときと消すときに、この相手を残した方として指すリードがあるかを引く。
CREATE INDEX lead_duplicate_of ON lead_revisions(json_extract(snapshot_json, '$.duplicate_of_id')) WHERE json_extract(snapshot_json, '$.duplicate_of_id') IS NOT NULL;
--> statement-breakpoint
-- メールアドレスは小文字にし、番号は区切りの記号を除いて、完全一致で引く。
CREATE INDEX lead_email ON lead_revisions(lower(json_extract(snapshot_json, '$.email')));
--> statement-breakpoint
CREATE INDEX lead_phone ON lead_revisions(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(json_extract(snapshot_json, '$.phone'), ' ', ''), '-', ''), '(', ''), ')', ''), '+', ''), '.', ''), '/', ''), 'ー', ''), '‐', ''), '−', ''));
--> statement-breakpoint
CREATE INDEX lead_mobile_phone ON lead_revisions(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(json_extract(snapshot_json, '$.mobile_phone'), ' ', ''), '-', ''), '(', ''), ')', ''), '+', ''), '.', ''), '/', ''), 'ー', ''), '‐', ''), '−', ''));
--> statement-breakpoint
-- 名前の一部と、従業員数と取得日の幅は、版の本文を読まずにこの索引だけで確かめる。
CREATE INDEX lead_search ON lead_revisions(record_id, revision, json_extract(snapshot_json, '$.company_name'), json_extract(snapshot_json, '$.person_name'), json_extract(snapshot_json, '$.employee_count'), json_extract(snapshot_json, '$.acquired_on'));
--> statement-breakpoint
CREATE TRIGGER lead_revision_no_update BEFORE UPDATE ON lead_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER lead_revision_head AFTER INSERT ON lead_revisions
BEGIN
  SELECT raise(ABORT, 'catalog_revision_conflict')
  WHERE NEW.revision IS NOT coalesce((SELECT revision FROM lead_heads WHERE record_id = NEW.record_id), 0) + 1;
  INSERT INTO lead_heads (record_id, revision) VALUES (NEW.record_id, NEW.revision)
    ON CONFLICT (record_id) DO UPDATE SET revision = excluded.revision;
END;
--> statement-breakpoint
CREATE TRIGGER lead_revision_deleted AFTER DELETE ON lead_revisions
BEGIN
  DELETE FROM lead_heads WHERE record_id = OLD.record_id AND revision = OLD.revision;
END;
--> statement-breakpoint
CREATE TRIGGER lead_heads_forward_only BEFORE UPDATE ON lead_heads
WHEN NEW.record_id IS NOT OLD.record_id OR NEW.revision <= OLD.revision
BEGIN SELECT raise(ABORT, 'catalog_head_backwards'); END;
--> statement-breakpoint
CREATE TRIGGER lead_heads_no_delete BEFORE DELETE ON lead_heads
WHEN EXISTS (SELECT 1 FROM lead_revisions saved WHERE saved.record_id = OLD.record_id AND saved.revision = OLD.revision)
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
-- 新しい業務の権限を、初期の管理者のロールに付ける。root は managed で後から変更できないため、ほかの業務と同じく直接含める。
INSERT OR IGNORE INTO system_iam_role_permissions (role_id, permission_key)
SELECT role.id, permission.value FROM system_iam_roles role
CROSS JOIN json_each('["lead:read","lead:write"]') permission
WHERE role.key = 'company:root';

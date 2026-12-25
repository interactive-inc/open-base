-- 売上の計上の版を足す。月の変え方と総額はドメインが確かめ、ここでは版の形と、消さないこと、同じ元の記録の計上が一つであることを守る。
CREATE TABLE revenue_schedule_revisions (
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
-- 同じ受注の明細、案件、契約の計上を一つにする。元の記録は最初の版から変わらない。明細の番号は受注だけが持つので、無ければ 0 と
-- みなす。元の記録の無い計上は、いくつでも置ける。
CREATE UNIQUE INDEX revenue_schedule_basis_once ON revenue_schedule_revisions(
  json_extract(snapshot_json, '$.basis.id'),
  json_extract(snapshot_json, '$.basis.type'),
  coalesce(json_extract(snapshot_json, '$.basis.line_number'), 0)
) WHERE revision = 1;
--> statement-breakpoint
-- 計上を、相手の取引先から引く。
CREATE INDEX revenue_schedule_counterparty ON revenue_schedule_revisions(json_extract(snapshot_json, '$.counterparty.id'));
--> statement-breakpoint
CREATE TRIGGER revenue_schedule_revision_append BEFORE INSERT ON revenue_schedule_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM revenue_schedule_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER revenue_schedule_revision_no_update BEFORE UPDATE ON revenue_schedule_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER revenue_schedule_revision_no_delete BEFORE DELETE ON revenue_schedule_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
-- 新しい業務の権限を、初期の管理者のロールに付ける。root は managed で後から変更できないため、ほかの業務と同じく直接含める。
INSERT OR IGNORE INTO system_iam_role_permissions (role_id, permission_key)
SELECT role.id, permission.value FROM system_iam_roles role
CROSS JOIN json_each('["revenue:read","revenue:write"]') permission
WHERE role.key = 'company:root';

-- 自社の口座、確かめた残高、入出金の版を足す。額の照合はドメインが確かめ、ここでは版の形と、消さないことを守る。
CREATE TABLE cash_account_revisions (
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
CREATE TRIGGER cash_account_revision_append BEFORE INSERT ON cash_account_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM cash_account_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER cash_account_revision_no_update BEFORE UPDATE ON cash_account_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER cash_account_revision_no_delete BEFORE DELETE ON cash_account_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TABLE cash_balance_revisions (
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
CREATE INDEX cash_balance_account_day ON cash_balance_revisions(json_extract(snapshot_json, '$.account_id'), json_extract(snapshot_json, '$.balance_on'));
--> statement-breakpoint
CREATE TRIGGER cash_balance_revision_append BEFORE INSERT ON cash_balance_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM cash_balance_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER cash_balance_revision_no_update BEFORE UPDATE ON cash_balance_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER cash_balance_revision_no_delete BEFORE DELETE ON cash_balance_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
CREATE TABLE cash_movement_revisions (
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
CREATE INDEX cash_movement_account_day ON cash_movement_revisions(json_extract(snapshot_json, '$.account_id'), json_extract(snapshot_json, '$.moved_on'));
--> statement-breakpoint
CREATE INDEX cash_movement_payment_request ON cash_movement_revisions(json_extract(snapshot_json, '$.payment_request_id'));
--> statement-breakpoint
CREATE TRIGGER cash_movement_revision_append BEFORE INSERT ON cash_movement_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM cash_movement_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER cash_movement_revision_no_update BEFORE UPDATE ON cash_movement_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE TRIGGER cash_movement_revision_no_delete BEFORE DELETE ON cash_movement_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_retained'); END;
--> statement-breakpoint
-- 新しい業務の権限を、初期の管理者のロールに付ける。root は managed で後から変更できないため、ほかの業務と同じく直接含める。
INSERT OR IGNORE INTO system_iam_role_permissions (role_id, permission_key)
SELECT role.id, permission.value FROM system_iam_roles role
CROSS JOIN json_each('["cash:read","cash:write"]') permission
WHERE role.key = 'company:root';

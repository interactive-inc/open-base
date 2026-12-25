-- 会社の休業日の暦の版を足す。一つの記録が一つの年の暦で、年の中の日と曜日の決まりはドメインが確かめる。
CREATE TABLE company_calendar_revisions (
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
-- 一つの年の暦は一つだけにする。年は最初の版から変わらないので、最初の版だけを比べる。年から暦を引くのにも使う。
CREATE UNIQUE INDEX company_calendar_year ON company_calendar_revisions(json_extract(snapshot_json, '$.year')) WHERE revision = 1;
--> statement-breakpoint
CREATE TRIGGER company_calendar_revision_append BEFORE INSERT ON company_calendar_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM company_calendar_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER company_calendar_revision_no_update BEFORE UPDATE ON company_calendar_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;

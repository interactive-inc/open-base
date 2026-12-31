-- 個人が保存した商談の集計条件。商談の値や集計結果は保管しない。
CREATE TABLE opportunity_report_revisions (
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
CREATE INDEX opportunity_reports_owner ON opportunity_report_revisions(actor_account_id, record_id, revision);
--> statement-breakpoint
-- 他の人の条件に追記せず、初版から順に保存する。
CREATE TRIGGER opportunity_report_revision_guard
BEFORE INSERT ON opportunity_report_revisions
WHEN NEW.revision <> 1 + coalesce((SELECT max(revision) FROM opportunity_report_revisions WHERE record_id = NEW.record_id AND actor_account_id = NEW.actor_account_id), 0)
BEGIN
  SELECT RAISE(ABORT, 'catalog_revision_conflict');
END;

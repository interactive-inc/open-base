-- 地域や販路で料金を分ける価格表。名前と使うかどうかだけを版で持ち、金額は商品の料金が価格表を指して持つ。
CREATE TABLE price_list_revisions (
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
CREATE TRIGGER price_list_append BEFORE INSERT ON price_list_revisions
WHEN NEW.revision != coalesce((SELECT max(revision) FROM price_list_revisions WHERE record_id = NEW.record_id), 0) + 1
BEGIN SELECT raise(ABORT, 'catalog_revision_conflict'); END;
--> statement-breakpoint
CREATE TRIGGER price_list_no_update BEFORE UPDATE ON price_list_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
-- 商品のどれかの版の料金が指す価格表は消せない。見積が指しているかは、消す前に入口が確かめる。
CREATE TRIGGER price_list_no_delete BEFORE DELETE ON price_list_revisions
WHEN EXISTS (
  SELECT 1 FROM offering_catalog_revisions offering,
    json_each(offering.snapshot_json, '$.plans') plan,
    json_each(plan.value, '$.prices') price
  WHERE json_extract(price.value, '$.price_list_id') = OLD.record_id
)
BEGIN SELECT raise(ABORT, 'catalog_revision_retained:price_list_referenced'); END;

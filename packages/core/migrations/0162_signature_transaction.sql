-- 取引の検索項目を持たない版も書き換えず、未入力として探せるようにする。
CREATE INDEX signature_transaction_date ON signature_revisions(json_extract(snapshot_json, '$.transaction.on'), record_id);
--> statement-breakpoint
CREATE INDEX signature_transaction_amount ON signature_revisions(json_extract(snapshot_json, '$.transaction.currency'), json_extract(snapshot_json, '$.transaction.amount_minor'), record_id);
--> statement-breakpoint
CREATE INDEX signature_transaction_party ON signature_revisions(lower(json_extract(snapshot_json, '$.transaction.counterparty_name')), record_id);

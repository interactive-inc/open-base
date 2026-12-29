-- 顧客ごとの商談の検索で、全商談の版を走査せずに済むようにする。
CREATE INDEX opportunity_customer ON opportunity_catalog_revisions (json_extract(snapshot_json, '$.customer_id'), record_id);

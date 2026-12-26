-- 取り消した商談を絞る一覧が、全ての商談の版を読まないように、取り消した版だけの索引を持つ。
CREATE INDEX opportunity_cancelled ON opportunity_catalog_revisions(record_id) WHERE json_extract(snapshot_json, '$.status') = 'cancelled';

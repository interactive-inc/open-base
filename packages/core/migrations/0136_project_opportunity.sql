-- 商談から案件を引く一覧と、商談を消す前の確かめが、全ての案件と工数の版を読まないように、商談を指す版だけの索引を持つ。
CREATE INDEX project_opportunity ON project_revisions(json_extract(snapshot_json, '$.opportunity_id')) WHERE json_extract(snapshot_json, '$.opportunity_id') IS NOT NULL;

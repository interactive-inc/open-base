-- 見積を商談で絞る一覧と、商談を消す前の確かめが、見積の全件を読まずに済むようにする。
CREATE INDEX quotation_opportunity ON quotation_catalog_revisions(json_extract(snapshot_json, '$.opportunity_id'), record_id);

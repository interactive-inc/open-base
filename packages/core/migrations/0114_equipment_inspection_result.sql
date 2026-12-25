-- 備品と施設を、最後の点検の結果で絞る索引。これまでの版は書き換えず、結果を残さなかった点検として読む。
CREATE INDEX equipment_inspection_result ON equipment_catalog_revisions(json_extract(snapshot_json, '$.inspection.result'), record_id);

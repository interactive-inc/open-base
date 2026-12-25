-- 組織の名称、別名、法人番号の検索と、都道府県か州、業種、従業員数の絞り込みを、版の本文を読まずにこの索引だけで確かめる。項目ごとの
-- 索引に分けると、一部の一致には使えず、当たりの多い条件では本文を読む版が減らない。
CREATE INDEX organization_search ON organization_revisions(record_id, revision, json_extract(snapshot_json, '$.name'), json_extract(snapshot_json, '$.aliases'), json_extract(snapshot_json, '$.corporate_number'), json_extract(snapshot_json, '$.region'), json_extract(snapshot_json, '$.industry'), json_extract(snapshot_json, '$.employee_count'));

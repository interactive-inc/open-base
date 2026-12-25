-- 確かめた人物でリードを引けるようにする。人物を消すときに、指しているリードがあるかも引く。前からある版は人物を指さない。
CREATE INDEX lead_person ON lead_revisions(json_extract(snapshot_json, '$.person_id')) WHERE json_extract(snapshot_json, '$.person_id') IS NOT NULL;

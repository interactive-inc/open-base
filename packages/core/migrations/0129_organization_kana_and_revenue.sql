-- 組織を、名称の読み、売上高の幅、決算の月でも、版の本文を読まずに探せるように、一覧の検索の索引を作り直す。版の行は変えない。
DROP INDEX organization_search;
--> statement-breakpoint
CREATE INDEX organization_search ON organization_revisions(record_id, revision, json_extract(snapshot_json, '$.name'), json_extract(snapshot_json, '$.aliases'), json_extract(snapshot_json, '$.corporate_number'), json_extract(snapshot_json, '$.region'), json_extract(snapshot_json, '$.industry'), json_extract(snapshot_json, '$.employee_count'), json_extract(snapshot_json, '$.name_kana'), json_extract(snapshot_json, '$.annual_revenue_yen'), json_extract(snapshot_json, '$.fiscal_year_end_month'));

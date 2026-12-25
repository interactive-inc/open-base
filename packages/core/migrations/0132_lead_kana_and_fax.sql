-- リードを会社名の読みでも、版の本文を読まずに探せるように、一覧の検索の索引を作り直す。FAXを断られたかを番号ごとに調べるために、
-- FAXの番号の完全一致の索引を足す。式の形は、電話番号の索引と同じにする。版の行は変えない。
DROP INDEX lead_search;
--> statement-breakpoint
CREATE INDEX lead_search ON lead_revisions(record_id, revision, json_extract(snapshot_json, '$.company_name'), json_extract(snapshot_json, '$.person_name'), json_extract(snapshot_json, '$.owner_employee_id'), json_extract(snapshot_json, '$.status'), json_extract(snapshot_json, '$.source'), json_extract(snapshot_json, '$.address.region'), json_extract(snapshot_json, '$.industry'), json_extract(snapshot_json, '$.employee_count'), json_extract(snapshot_json, '$.acquired_on'), json_extract(snapshot_json, '$.company_name_kana'));
--> statement-breakpoint
CREATE INDEX lead_fax ON lead_revisions(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(json_extract(snapshot_json, '$.fax'), ' ', ''), '-', ''), '(', ''), ')', ''), '+', ''), '.', ''), '/', ''), 'ー', ''), '‐', ''), '−', ''));

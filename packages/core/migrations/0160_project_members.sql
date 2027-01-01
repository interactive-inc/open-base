-- 閲覧を限定した版だけを引き、最新の版と照らす。従来の案件は全ての版をそのまま保つ。
CREATE INDEX project_members ON project_revisions(record_id, revision)
WHERE json_extract(snapshot_json, '$.member_employee_ids') IS NOT NULL;

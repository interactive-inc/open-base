-- 取引先の案件、従業員の工数、作業日の範囲の工数を、案件と工数の全ての版を読まずに引く索引。
CREATE INDEX project_revisions_by_customer ON project_revisions(customer_id);
--> statement-breakpoint
CREATE INDEX project_records_by_employee ON project_records(employee_id, kind, id);
--> statement-breakpoint
CREATE INDEX project_effort_day ON project_revisions(json_extract(snapshot_json, '$.worked_on'));

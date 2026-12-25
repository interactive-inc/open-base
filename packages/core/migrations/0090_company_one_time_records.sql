-- 一度きりの移行の記録と、どこからも読まない表を消す。台帳に無い事実が1件でも残っていれば、CHECK に反して全体が止まる。
CREATE TABLE company_dropped_table_check (missing INTEGER NOT NULL CHECK (missing = 0));
--> statement-breakpoint
-- 元の記録をここだけに置く表は、空のときだけ消す。
INSERT INTO company_dropped_table_check (missing)
SELECT (SELECT count(*) FROM company_grade_award_archives)
  + (SELECT count(*) FROM company_calendar_days)
  + (SELECT count(*) FROM company_responsibility_source_adoptions)
  + (SELECT count(*) FROM company_responsibility_source_cutovers);
--> statement-breakpoint
-- 移行を載せたという記録は、同じ理由の版がその会社の版の範囲で台帳にあるときだけ消す。
INSERT INTO company_dropped_table_check (missing)
SELECT count(*) FROM (
  SELECT expected_revision, organization_revision, reason FROM company_responsibility_resource_adoptions
  UNION ALL SELECT expected_revision, organization_revision, reason FROM company_employee_resource_adoptions
  UNION ALL SELECT expected_revision, organization_revision, reason FROM company_organization_resource_adoptions
  UNION ALL SELECT expected_revision, organization_revision, reason FROM company_definition_resource_adoptions
) adoption
WHERE NOT EXISTS (
  SELECT 1 FROM company_resource_revisions revision
  WHERE revision.organization_revision > adoption.expected_revision
    AND revision.organization_revision <= adoption.organization_revision
    AND revision.reason = adoption.reason
);
--> statement-breakpoint
INSERT INTO company_dropped_table_check (missing)
SELECT count(*) FROM company_workforce_connection_completions
WHERE employee_count > (SELECT count(*) FROM company_resource_heads WHERE resource_type = 'employee')
  OR employment_count > (SELECT count(*) FROM company_resource_heads WHERE resource_type = 'employment');
--> statement-breakpoint
DROP TABLE company_dropped_table_check;
--> statement-breakpoint
DROP TRIGGER company_responsibility_adoption_completion_guard;
--> statement-breakpoint
DROP TABLE company_responsibility_source_cutovers;
--> statement-breakpoint
DROP TABLE company_responsibility_source_adoptions;
--> statement-breakpoint
DROP TABLE company_responsibility_resource_adoptions;
--> statement-breakpoint
DROP TABLE company_employee_resource_adoptions;
--> statement-breakpoint
DROP TABLE company_organization_resource_adoptions;
--> statement-breakpoint
DROP TABLE company_definition_resource_adoptions;
--> statement-breakpoint
DROP TABLE company_workforce_connection_completions;
--> statement-breakpoint
DROP TABLE company_grade_award_archives;
--> statement-breakpoint
DROP TABLE company_calendar_days;

-- 商談の版に、担当の従業員、担当の部署、関係者を足す。これまでの版は、どれも決まっていないものとして残す。
DROP TRIGGER opportunity_catalog_no_update;
--> statement-breakpoint
UPDATE opportunity_catalog_revisions SET snapshot_json = json_insert(
  snapshot_json, '$.owner_employee_id', NULL, '$.organization_unit_id', NULL, '$.stakeholders', json('[]')
);
--> statement-breakpoint
CREATE TRIGGER opportunity_catalog_no_update BEFORE UPDATE ON opportunity_catalog_revisions
BEGIN SELECT raise(ABORT, 'catalog_revision_immutable'); END;
--> statement-breakpoint
CREATE INDEX opportunity_owner ON opportunity_catalog_revisions(json_extract(snapshot_json, '$.owner_employee_id'), record_id);
--> statement-breakpoint
CREATE INDEX opportunity_organization_unit ON opportunity_catalog_revisions(json_extract(snapshot_json, '$.organization_unit_id'), record_id);

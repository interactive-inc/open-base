-- 会社の版を進めるたびに台帳の全体を見直す検査を外す。参照先、期間の重なり、上下の輪は、保存の前に、触れた記録と
-- その参照先だけを見て確かめる。同時の保存は、会社の版が1ずつ進むことで止まる。
-- 履歴の書き換えと削除を断る trigger、版の順の検査、一意の索引は残す。
DROP TRIGGER company_account_employee_resource_commit_guard;
--> statement-breakpoint
DROP TRIGGER company_assignment_employment_projection_guard;
--> statement-breakpoint
DROP TRIGGER company_employment_authority_commit_guard;
--> statement-breakpoint
DROP TRIGGER company_employment_employer_commit_guard;
--> statement-breakpoint
DROP TRIGGER company_governance_organization_revision_guard;
--> statement-breakpoint
DROP TRIGGER company_governance_reference_period_commit_guard;
--> statement-breakpoint
DROP TRIGGER company_grade_assignment_commit_guard;
--> statement-breakpoint
DROP TRIGGER company_organization_resource_commit_guard;
--> statement-breakpoint
DROP TRIGGER company_organization_resource_operation_commit_guard;
--> statement-breakpoint
DROP TRIGGER company_personnel_reporting_commit_guard;
--> statement-breakpoint
DROP TRIGGER company_place_reference_period_commit_guard;
--> statement-breakpoint
DROP TRIGGER company_reporting_employment_commit_guard;
--> statement-breakpoint
DROP TRIGGER company_reporting_reference_period_commit_guard;
--> statement-breakpoint
DROP TRIGGER company_responsibility_assignment_revision_guard;
--> statement-breakpoint
DROP TRIGGER company_responsibility_source_revision_guard;
--> statement-breakpoint
DROP TRIGGER company_workforce_projection_guard;
--> statement-breakpoint
DROP TRIGGER company_account_employee_resource_owner_guard;
--> statement-breakpoint
DROP TRIGGER company_authority_scope_reference_guard;
--> statement-breakpoint
DROP TRIGGER company_collective_body_membership_reference_guard;
--> statement-breakpoint
DROP TRIGGER company_employment_contract_term_insert_guard;
--> statement-breakpoint
DROP TRIGGER company_grade_assignment_owner_guard;
--> statement-breakpoint
DROP TRIGGER company_office_assignment_reference_guard;
--> statement-breakpoint
DROP TRIGGER company_officer_holder_in_use_guard;
--> statement-breakpoint
DROP TRIGGER company_officer_identity_guard;
--> statement-breakpoint
DROP TRIGGER company_officer_reference_guard;
--> statement-breakpoint
DROP TRIGGER company_officer_term_guard;
--> statement-breakpoint
DROP TRIGGER company_organizational_authority_scope_guard;
--> statement-breakpoint
DROP TRIGGER company_organizational_office_reference_guard;
--> statement-breakpoint
DROP TRIGGER company_position_job_guard;
--> statement-breakpoint
DROP TRIGGER company_responsibility_assignment_reference_guard;
--> statement-breakpoint
DROP TRIGGER company_site_legal_entity_guard;
--> statement-breakpoint
DROP TRIGGER company_workforce_resource_owner_guard;
--> statement-breakpoint
DROP TRIGGER company_workforce_resource_reference_guard;
--> statement-breakpoint
DROP TRIGGER company_workforce_resource_void_guard;
--> statement-breakpoint
DROP TRIGGER company_workplace_site_guard;
--> statement-breakpoint
DROP TRIGGER company_employment_authority_organization_guard;
--> statement-breakpoint
DROP TRIGGER company_organization_assignment_source_completion_guard;
--> statement-breakpoint
DROP TRIGGER company_organization_change_operations_completion_guard;
--> statement-breakpoint
DROP TRIGGER company_organization_resource_operation_guard;
--> statement-breakpoint
DROP TRIGGER company_personnel_reporting_completion_guard;
--> statement-breakpoint
DROP TRIGGER company_responsibility_assignment_operation_guard;
--> statement-breakpoint
DROP TRIGGER company_responsibility_source_completion_guard;
--> statement-breakpoint
DROP TRIGGER company_organization_resource_binding_guard;
--> statement-breakpoint
DROP TRIGGER company_personnel_reporting_coverage_insert_guard;
--> statement-breakpoint
DROP TRIGGER company_employment_authority_projection_guard;
--> statement-breakpoint
DROP TRIGGER company_reporting_employment_projection_guard;
--> statement-breakpoint
DROP TRIGGER company_responsibility_assignment_lifecycle_guard;
--> statement-breakpoint
DROP TRIGGER company_responsibility_lifecycle_completion_guard;
--> statement-breakpoint
-- 終える操作は、件数と版が合うことだけを確かめる。
CREATE TRIGGER company_organization_change_operations_completion_guard
BEFORE UPDATE OF status ON company_organization_change_operations
BEGIN
  SELECT RAISE(ABORT, 'organization change operation is incomplete')
  WHERE OLD.status != 'PENDING'
    OR NEW.status != 'COMPLETED'
    OR NEW.applied_count != NEW.change_count
    OR NOT EXISTS (
      SELECT 1 FROM company_organization_lifecycle_states state
      WHERE state.id = 1 AND state.revision = NEW.resulting_revision
    );
END;
--> statement-breakpoint
-- 外した trigger だけが使っていた view。
DROP VIEW company_account_employee_link_periods;
--> statement-breakpoint
DROP VIEW company_employment_contract_term_violations;
--> statement-breakpoint
DROP VIEW company_employment_employer_reference_violations;
--> statement-breakpoint
DROP VIEW company_governance_organization_reference_violations;
--> statement-breakpoint
DROP VIEW company_governance_organization_unit_coverage;
--> statement-breakpoint
DROP VIEW company_governance_reference_period_violations;
--> statement-breakpoint
DROP VIEW company_governance_resource_coverage;
--> statement-breakpoint
DROP VIEW company_governance_resource_references;
--> statement-breakpoint
DROP VIEW company_grade_assignment_coverage;
--> statement-breakpoint
DROP VIEW company_grade_assignment_violations;
--> statement-breakpoint
DROP VIEW company_organization_resource_mismatches;
--> statement-breakpoint
DROP VIEW company_personnel_reporting_assignment_coverage;
--> statement-breakpoint
DROP VIEW company_place_reference_period_violations;
--> statement-breakpoint
DROP VIEW company_governance_resource_periods;
--> statement-breakpoint
DROP VIEW company_grade_assignment_periods;
--> statement-breakpoint
DROP VIEW company_personnel_reporting_periods;
--> statement-breakpoint
DROP VIEW company_reporting_employment_violations;
--> statement-breakpoint
DROP VIEW company_reporting_reference_period_violations;
--> statement-breakpoint
DROP VIEW company_employment_authority_violations;
--> statement-breakpoint
DROP VIEW company_account_employee_link_period_violations;
--> statement-breakpoint
DROP VIEW company_responsibility_assignment_overlaps;
--> statement-breakpoint
DROP VIEW company_responsibility_source_mismatches;
--> statement-breakpoint
-- 触れた記録の周りを引く索引。種別だけで選ぶ照会からは見えないように、その属性を持つ行だけを入れる。
CREATE INDEX company_resource_revisions_employee_lookup_idx
  ON company_resource_revisions (organization_id, json_extract(attributes_json, '$.employeeId'), resource_type)
  WHERE json_extract(attributes_json, '$.employeeId') IS NOT NULL;
--> statement-breakpoint
CREATE INDEX company_resource_revisions_manager_lookup_idx
  ON company_resource_revisions (organization_id, json_extract(attributes_json, '$.managerEmployeeId'))
  WHERE json_extract(attributes_json, '$.managerEmployeeId') IS NOT NULL;
--> statement-breakpoint
DROP INDEX company_resource_revisions_link_employee_lookup_idx;
--> statement-breakpoint
DROP INDEX company_resource_revisions_employment_employee_lookup_idx;

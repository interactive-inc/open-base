import { sql, type SQL } from "drizzle-orm"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/domain/definitions/company-organization-identity.definition"

/** 同一バッチに組み込む文を値ごと組み立てる。実行と監査は呼び出し元がまとめる。 */
export const assignmentChanges = Object.freeze({
  bindReportingRelation(
    input: Readonly<{
      resourceId: string
      employeeId: string
      employmentId: string
      organizationUnitId: string
      assignmentType: string
      recordedByActionId: string
    }>,
  ): SQL {
    return sql`INSERT INTO company_personnel_reporting_bindings
            (resource_id, employee_id, employment_id, organization_unit_id, assignment_type, recorded_by_action_id)
            VALUES (${input.resourceId}, ${input.employeeId}, ${input.employmentId}, ${input.organizationUnitId}, ${input.assignmentType}, ${input.recordedByActionId})`
  },

  bindAssignment(
    input: Readonly<{
      resourceId: string
      employeeId: string
      resourceRevision: number
      recordedAt: number
    }>,
  ): SQL {
    return sql`INSERT INTO company_assignment_resource_bindings
          (resource_id, organization_id, employee_id, resource_revision, recorded_at)
          VALUES (${input.resourceId}, ${COMPANY_DEFAULT_ORGANIZATION_ID}, ${input.employeeId}, ${input.resourceRevision}, ${input.recordedAt})
          ON CONFLICT (resource_id) DO UPDATE SET resource_revision = excluded.resource_revision, recorded_at = excluded.recorded_at`
  },

  bindAssignmentPeriod(
    input: Readonly<{
      periodId: string
      resourceId: string
      periodRevision: number
      sourceRevision: number
    }>,
  ): SQL {
    return sql`INSERT INTO company_assignment_period_bindings
            (period_id, resource_id, period_revision, source_revision) VALUES (${input.periodId}, ${input.resourceId}, ${input.periodRevision}, ${input.sourceRevision})
            ON CONFLICT (period_id) DO UPDATE SET period_revision = excluded.period_revision, source_revision = excluded.source_revision`
  },

  appendAssignmentPeriod(
    input: Readonly<{
      periodId: string
      revision: number
      employmentId: string
      employeeId: string
      organizationUnitId: string
      assignmentType: string
      positionTitle: string | null
      managerEmployeeId: string | null
      startsOn: string
      endsOn: string | null
      isVoid: number
      recordedByActionId: string
      recordedAt: number
    }>,
  ): SQL {
    return sql`INSERT INTO company_organization_assignment_period_versions
             (period_id, revision, employment_id, employee_id, organization_unit_id,
              assignment_type, position_title, manager_employee_id, starts_on, ends_on,
              is_void, recorded_by_action_id, recorded_at)
             VALUES (${input.periodId}, ${input.revision}, ${input.employmentId}, ${input.employeeId}, ${input.organizationUnitId}, ${input.assignmentType}, ${input.positionTitle}, ${input.managerEmployeeId}, ${input.startsOn}, ${input.endsOn}, ${input.isVoid}, ${input.recordedByActionId}, ${input.recordedAt})`
  },

  appendResponsibilityPeriod(
    input: Readonly<{
      periodId: string
      revision: number
      employmentId: string
      employeeId: string
      organizationUnitId: string
      responsibilityType: string
      startsOn: string
      endsOn: string | null
      isVoid: number
      recordedByActionId: string
      recordedAt: number
    }>,
  ): SQL {
    return sql`INSERT INTO company_organization_responsibility_period_versions
             (period_id, revision, employment_id, employee_id, organization_unit_id,
              responsibility_type,
              starts_on, ends_on, is_void, recorded_by_action_id, recorded_at)
             VALUES (${input.periodId}, ${input.revision}, ${input.employmentId}, ${input.employeeId}, ${input.organizationUnitId}, ${input.responsibilityType}, ${input.startsOn}, ${input.endsOn}, ${input.isVoid}, ${input.recordedByActionId}, ${input.recordedAt})`
  },

  registerOrganizationChange(
    input: Readonly<{
      id: string
      expectedRevision: number
      changeCount: number
      recordedAt: number
      actorAccountId: string
      reason: string
      evidenceReferencesJson: string
    }>,
  ): SQL {
    return sql`INSERT INTO company_organization_change_operations
             (id, expected_revision, change_count, applied_count,
              resulting_revision, status, recorded_at, actor_account_id,
              reason, evidence_references_json)
           VALUES (${input.id}, ${input.expectedRevision}, ${input.changeCount}, 0, ${input.expectedRevision} + ${input.changeCount}, 'PENDING', ${input.recordedAt}, ${input.actorAccountId}, ${input.reason}, ${input.evidenceReferencesJson})`
  },

  completeOrganizationChange(id: string): SQL {
    return sql`UPDATE company_organization_change_operations
           SET status = 'COMPLETED'
           WHERE id = ${id} AND status = 'PENDING'`
  },
})

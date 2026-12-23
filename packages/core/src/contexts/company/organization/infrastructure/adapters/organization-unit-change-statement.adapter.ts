import type { Context } from "@open-base/core/lib/database/execution-context"
import type { OrganizationWorkforceChangeEntity } from "@open-base/core/company/organization/domain/entities/organization-workforce-change.entity"
import { sql } from "drizzle-orm"
import {
  organizationAssignmentPeriodVersions,
  organizationChangeOperations,
  organizationResponsibilityPeriodVersions,
  organizationUnitPeriodVersions,
  organizationUnits,
} from "@open-base/core/database/schema/company/organization/organization"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { OrgAssignmentPeriod } from "@open-base/core/company/workforce/domain/values/org-assignment-period.value"
import type { OrgResponsibilityPeriod } from "@open-base/core/company/workforce/domain/values/org-responsibility-period.value"

/** 公開APIと既存の組織変更が共有する、期間台帳の一括保存statement。 */
export class OrganizationUnitChangeStatementAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  prepare(
    change: OrganizationWorkforceChangeEntity,
    requestFingerprint: string,
  ): ReadonlyArray<D1PreparedStatement> {
    const statements: D1PreparedStatement[] = [
      toD1Statement(
        this.c.env.DB,
        sql`INSERT INTO ${organizationChangeOperations}
           (id, expected_revision, change_count, applied_count, resulting_revision, status,
            recorded_at, actor_account_id, reason, evidence_references_json,
            request_fingerprint, operation_key)
         VALUES (${change.operationId}, ${change.expectedRevision}, ${change.periodCount}, 0, ${change.expectedRevision} + ${change.periodCount}, 'PENDING', ${change.recordedAt}, ${change.actorAccountId}, ${change.reason}, ${JSON.stringify(change.evidenceReferences)}, ${requestFingerprint}, ${change.operationKey})`,
      ),
    ]

    for (const period of change.responsibilities.filter((period) => period.isVoid)) {
      statements.push(this.responsibilityStatement(period))
    }

    for (const period of change.assignments.filter((period) => period.isVoid)) {
      statements.push(this.assignmentStatement(period))
    }

    for (const identity of change.organizationUnits) {
      statements.push(
        toD1Statement(
          this.c.env.DB,
          sql`INSERT INTO ${organizationUnits} (id, created_at) VALUES (${identity.id}, ${identity.createdAt})`,
        ),
      )
    }

    for (const period of change.unitPeriods) {
      statements.push(
        toD1Statement(
          this.c.env.DB,
          sql`INSERT INTO ${organizationUnitPeriodVersions}
             (period_id, revision, organization_unit_id, code, official_name, kind,
              parent_organization_unit_id, starts_on, ends_on, is_void,
              recorded_by_action_id, recorded_at)
           VALUES (${period.periodId}, ${period.revision}, ${period.organizationUnitId}, ${period.code}, ${period.officialName}, ${period.kind}, ${period.parentOrganizationUnitId}, ${period.startsOn}, ${period.endsOn}, ${period.isVoid ? 1 : 0}, ${period.recordedByActionId}, ${period.recordedAt})`,
        ),
      )
    }

    for (const period of change.assignments.filter((period) => !period.isVoid)) {
      statements.push(this.assignmentStatement(period))
    }

    for (const period of change.responsibilities.filter((period) => !period.isVoid)) {
      statements.push(this.responsibilityStatement(period))
    }

    statements.push(
      toD1Statement(
        this.c.env.DB,
        sql`UPDATE ${organizationChangeOperations} SET status = 'COMPLETED' WHERE id = ${change.operationId} AND status = 'PENDING'`,
      ),
    )

    return statements
  }

  private assignmentStatement(period: OrgAssignmentPeriod): D1PreparedStatement {
    return toD1Statement(
      this.c.env.DB,
      sql`INSERT INTO ${organizationAssignmentPeriodVersions}
      (period_id, revision, employment_id, employee_id, organization_unit_id, assignment_type,
       position_title, manager_employee_id, starts_on, ends_on, is_void, recorded_by_action_id, recorded_at)
      VALUES (${period.periodId}, ${period.revision}, ${period.employmentId}, ${period.employeeId}, ${period.organizationUnitId}, ${period.assignmentType}, ${period.positionTitle}, ${period.managerEmployeeId}, ${period.startsOn}, ${period.endsOn}, ${period.isVoid ? 1 : 0}, ${period.recordedByActionId}, ${period.recordedAt})`,
    )
  }
  private responsibilityStatement(period: OrgResponsibilityPeriod): D1PreparedStatement {
    return toD1Statement(
      this.c.env.DB,
      sql`INSERT INTO ${organizationResponsibilityPeriodVersions}
      (period_id, revision, employment_id, employee_id, organization_unit_id, responsibility_type, starts_on, ends_on, is_void, recorded_by_action_id, recorded_at)
      VALUES (${period.periodId}, ${period.revision}, ${period.employmentId}, ${period.employeeId}, ${period.organizationUnitId}, ${period.responsibilityType}, ${period.startsOn}, ${period.endsOn}, ${period.isVoid ? 1 : 0}, ${period.recordedByActionId}, ${period.recordedAt})`,
    )
  }
}

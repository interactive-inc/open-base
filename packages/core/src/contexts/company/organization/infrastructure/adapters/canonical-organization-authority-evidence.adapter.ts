import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import type { ManagementRelation } from "@open-base/core/company/organization/domain/values/management-relation.value"
import type { OrganizationalAuthorityEvidence } from "@open-base/core/company/organization/domain/values/organizational-authority-evidence.value"
import type { ResponsibilityPeriod } from "@open-base/core/company/workforce/domain/values/responsibility-period.value"
import type { Context } from "@open-base/core/lib/database/execution-context"

/** 判断の資格の根拠を、手続きの証拠として残す形にする。根拠にした台帳の記録と版を必ず含める。 */
export class CanonicalOrganizationAuthorityEvidenceAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  serialize(
    value: OrganizationalAuthorityEvidence,
    asOf: CalendarDate,
  ): Readonly<Record<string, unknown>> {
    if (value.kind === "employee") {
      return { type: "employee", employee_id: value.employeeId }
    }

    if (value.kind === "direct_manager") {
      return { type: "reporting_relation", ...this.relation(value.relation), as_of: asOf }
    }

    if (value.kind === "management_chain") {
      return {
        type: "management_chain",
        path: value.path.map((relation) => ({ ...this.relation(relation), as_of: asOf })),
      }
    }

    if (value.kind === "responsibility") {
      return {
        type: "responsibility",
        ...this.responsibility(value.responsibility),
        responsibility_type: value.responsibility.responsibilityType,
        as_of: asOf,
      }
    }

    return {
      type: "lifecycle_responsibility",
      scope: value.subjectAssignment === null ? "target" : "subject",
      subject_assignment:
        value.subjectAssignment === null
          ? null
          : {
              employee_id: value.subjectAssignment.employeeId,
              organization_unit_id: value.subjectAssignment.organizationUnitId,
              assignment_period_id: value.subjectAssignment.periodId,
              assignment_revision: value.subjectAssignment.revision,
            },
      ...this.responsibility(value.responsibility),
      as_of: asOf,
    }
  }

  private relation(relation: ManagementRelation) {
    return {
      employee_id: relation.employeeId,
      manager_employee_id: relation.managerEmployeeId,
      organization_unit_id: relation.organizationUnitId,
      reporting_relation_id: relation.reportingRelationId,
      reporting_relation_revision: relation.reportingRelationRevision,
    }
  }

  private responsibility(responsibility: ResponsibilityPeriod) {
    return {
      employee_id: responsibility.employeeId,
      organization_unit_id: responsibility.organizationUnitId,
      responsibility_period_id: responsibility.periodId,
      responsibility_revision: responsibility.revision,
    }
  }
}

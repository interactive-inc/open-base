import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import type { OrganizationUnitId } from "@open-base/core/company/kernel/domain/values/organization-unit-id.value"
import type { OrgResponsibilityTypeValue } from "@open-base/core/company/kernel/domain/values/org-responsibility-type.value"
import type { WorkforcePeriodId } from "@open-base/core/company/kernel/domain/values/workforce-period-id.value"
import type { ManagementRelation } from "@open-base/core/company/organization/domain/values/management-relation.value"

type ResponsibilityEvidence = Readonly<{
  employeeId: EmployeeId
  organizationUnitId: OrganizationUnitId
  responsibilityType: OrgResponsibilityTypeValue["type"]
  responsibilityPeriodId: WorkforcePeriodId
  responsibilityRevision: number
  asOf: CalendarDate
}>

type AssignmentEvidence = Readonly<{
  employeeId: EmployeeId
  managerEmployeeId: EmployeeId | null
  organizationUnitId: OrganizationUnitId
  assignmentPeriodId: WorkforcePeriodId
  assignmentRevision: number
  asOf: CalendarDate
}>

/** 候補が判断の資格を持つ根拠。手続きの証拠として保存する前の、Companyの語彙での形。 */
export type OrganizationalAuthorityEvidence =
  | Readonly<{ kind: "employee"; employeeId: EmployeeId }>
  | Readonly<{
      kind: "direct_manager"
      assignment: Extract<ManagementRelation, Readonly<{ assignmentPeriodId: unknown }>>
    }>
  | Readonly<{
      kind: "direct_manager"
      reportingRelation: Extract<ManagementRelation, Readonly<{ reportingRelationId: unknown }>>
    }>
  | Readonly<{
      kind: "organization_manager"
      scope: "subject" | "target"
      subjectAssignment: AssignmentEvidence | null
      responsibility: ResponsibilityEvidence
    }>
  | Readonly<{ kind: "responsibility"; responsibility: ResponsibilityEvidence }>
  | Readonly<{ kind: "management_chain"; path: ReadonlyArray<ManagementRelation> }>

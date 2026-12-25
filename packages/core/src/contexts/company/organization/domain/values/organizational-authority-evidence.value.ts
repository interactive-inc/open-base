import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import type { ManagementRelation } from "@open-base/core/company/organization/domain/values/management-relation.value"
import type { AssignmentPeriod } from "@open-base/core/company/workforce/domain/values/assignment-period.value"
import type { ResponsibilityPeriod } from "@open-base/core/company/workforce/domain/values/responsibility-period.value"

/** 候補が判断の資格を持つ根拠。手続きの証拠として保存する前の、Companyの語彙での形。 */
export type OrganizationalAuthorityEvidence =
  | Readonly<{ kind: "employee"; employeeId: EmployeeId }>
  | Readonly<{ kind: "direct_manager"; relation: ManagementRelation }>
  | Readonly<{
      kind: "organization_manager"
      /** 本人の所属から決めたときの所属。対象の部署を指定したときは null。 */
      subjectAssignment: AssignmentPeriod | null
      responsibility: ResponsibilityPeriod
    }>
  | Readonly<{ kind: "responsibility"; responsibility: ResponsibilityPeriod }>
  | Readonly<{ kind: "management_chain"; path: ReadonlyArray<ManagementRelation> }>

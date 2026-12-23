import type { OrgResponsibilityPeriod } from "@open-base/core/company/workforce/domain/values/org-responsibility-period.value"

/** 公開した責務の割り当てが、どの在籍・組織単位・定義に対するものかを示す出どころ。 */
export type CompanyResponsibilitySource = Readonly<{
  employeeId: OrgResponsibilityPeriod["employeeId"]
  employmentId: OrgResponsibilityPeriod["employmentId"]
  organizationUnitId: OrgResponsibilityPeriod["organizationUnitId"]
  responsibilityType: OrgResponsibilityPeriod["responsibilityType"]
  responsibilityId: string
  authorityScopeId: string
}>

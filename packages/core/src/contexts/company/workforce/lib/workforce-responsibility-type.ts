import {
  type OrgResponsibilityType,
  isValidOrgResponsibilityType,
} from "@open-base/core/company/kernel/lib/org-responsibility-type"
import { InvalidOrganizationResponsibilityTypeError } from "@open-base/core/company/workforce/domain/errors"
import { type OrgResponsibilityPeriod } from "@open-base/core/company/kernel/domain/values/lifecycle-schedule.value"

/** 永続化された責任区分を正規化済みのCompany識別子へ復元する。 */
function restoreWorkforceResponsibilityType(value: string): OrgResponsibilityType {
  if (!isValidOrgResponsibilityType(value)) {
    throw new InvalidOrganizationResponsibilityTypeError()
  }
  return value
}

/** 人事発令の部署責任者表現を正規化し、その他の責務識別子を保持する。 */
function parseWorkforceResponsibilityType(value: OrgResponsibilityPeriod["responsibilityType"]) {
  return restoreWorkforceResponsibilityType(value === "department_manager" ? "MANAGER" : value)
}

export const workforceResponsibilityType = Object.freeze({
  restoreWorkforceResponsibilityType,
  parseWorkforceResponsibilityType,
})

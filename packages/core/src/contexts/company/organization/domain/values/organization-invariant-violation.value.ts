import type { OrganizationInvariantCode } from "@open-base/core/company/organization/domain/definitions/organization-invariant.definition"

export class OrganizationInvariantViolationValue {
  constructor(
    readonly code: OrganizationInvariantCode,
    readonly message: string,
  ) {
    Object.freeze(this)
  }
}

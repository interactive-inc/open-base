import type { PersonnelActionInput } from "@open-base/core/company/personnel/lib/lifecycle-types"
import { personnelPositionReferenceSchema } from "@open-base/core/company/personnel/lib/personnel-position-reference"
import { CompanyValidationError } from "@open-base/core/company/kernel/domain/errors"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/lib/company-organization-identity"

export class ValidatePersonnelPositionReferenceService {
  /** 人事発令の役職根拠を、確定する会社版と発効日に一致させる。 */
  validate(props: {
    input: PersonnelActionInput
    expectedCompanyRevision?: number
  }): CompanyValidationError | null {
    const action = props.input.kind === "corrected" ? props.input.replacementAction : props.input

    if (!("positionReference" in action) || action.positionReference === undefined) {
      return null
    }

    const reference = personnelPositionReferenceSchema.safeParse(action.positionReference)

    if (
      !reference.success ||
      reference.data.organizationId !== COMPANY_DEFAULT_ORGANIZATION_ID ||
      reference.data.organizationRevision !== props.expectedCompanyRevision ||
      reference.data.effectiveOn !== action.eventOn
    ) {
      return new CompanyValidationError(
        "役職の参照根拠が確認した会社版・発効日と一致しません",
        "invalid_change",
      )
    }

    return null
  }
}

import { ReadPersonnelPosition } from "@open-base/core/company/personnel/interface/queries/read-personnel-position"
import {
  CompanyOperationError,
  CompanyValidationError,
} from "@open-base/core/company/kernel/domain/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { z } from "zod"
import type { wirePersonnelActionInputSchema } from "@/api/http/company/personnel-action-input"
import { PersonnelActionInputValue } from "@open-base/core/company/personnel/domain/values/personnel-action-input.value"

type WirePersonnelActionInput = z.infer<typeof wirePersonnelActionInputSchema>

type NonCorrectionWireInput = Exclude<WirePersonnelActionInput, { kind: "corrected" }>

async function resolveNonCorrection(
  positions: ReadPersonnelPosition,
  action: NonCorrectionWireInput,
  organizationRevision: number,
): Promise<unknown> {
  if (!("positionCode" in action)) {
    return action
  }
  if (action.departmentCode == null && action.positionCode != null) {
    return new CompanyValidationError(
      "役職は配属先組織とあわせて指定してください",
      "invalid_change",
    )
  }
  const { positionCode, ...rest } = action
  if (positionCode == null) {
    return { ...rest, positionTitle: null }
  }
  const position = await positions.execute({
    code: positionCode,
    effectiveOn: action.eventOn,
    organizationRevision,
  })
  return position instanceof CompanyOperationError
    ? position
    : { ...rest, positionTitle: position.title, positionReference: position.reference }
}

/** HTTPの役職codeをCompanyの正規な役職名へ解決し、発令入力を確定する。 */
export async function resolvePersonnelActionInput(
  context: Context,
  wire: WirePersonnelActionInput,
  organizationRevision: number,
): Promise<PersonnelActionInputValue["action"] | CompanyOperationError> {
  const positions = new ReadPersonnelPosition(context)
  if (wire.kind === "corrected") {
    const replacement = await resolveNonCorrection(
      positions,
      wire.replacementAction,
      organizationRevision,
    )
    if (replacement instanceof CompanyOperationError) {
      return replacement
    }
    const corrected = PersonnelActionInputValue.create({ ...wire, replacementAction: replacement })
    return corrected instanceof CompanyValidationError ? corrected : corrected.action
  }
  const resolved = await resolveNonCorrection(positions, wire, organizationRevision)
  if (resolved instanceof CompanyOperationError) {
    return resolved
  }
  const input = PersonnelActionInputValue.create(resolved)
  return input instanceof CompanyValidationError ? input : input.action
}

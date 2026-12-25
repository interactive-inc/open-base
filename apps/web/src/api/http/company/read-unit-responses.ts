import type { Context } from "@open-base/core/lib/database/execution-context"
import { ReadUnits } from "@open-base/core/company/organization/interface/queries/read-units"
import type { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import {
  CompanyAuthenticationRequiredError,
  CompanyReadForbiddenError,
  CompanyReadUnavailableError,
} from "@/api/http/company/errors"

type Props = Readonly<{
  actor: CompanyActorValue | undefined
  /** 省くと、見える集まりを全て返す。 */
  unitId?: string
}>

/** 見える集まりを、一員と一緒に HTTP の応答の形で返す。 */
export async function readUnitResponses(c: Context, props: Props) {
  if (props.actor === undefined) {
    throw new CompanyAuthenticationRequiredError()
  }
  if (!props.actor.canUseUnits()) {
    throw new CompanyReadForbiddenError()
  }

  const accountId = props.actor.accountId
  const units = await new ReadUnits(c).execute({ actor: props.actor, unitId: props.unitId })
  if (units instanceof Error) {
    throw new CompanyReadUnavailableError(units)
  }

  return units.map((unit) => {
    const mine = unit.members.find((member) => member.accountId === accountId)

    return {
      id: unit.id,
      code: unit.code,
      name: unit.name,
      kind: unit.kind,
      type: unit.membership === "appointed" ? ("department" as const) : ("team" as const),
      purpose: unit.purpose,
      parent_id: unit.parentId,
      private: unit.isPrivate,
      restricted: unit.isRestricted,
      undisclosed: unit.isUndisclosed,
      charted: unit.isCharted,
      archived_at: unit.archivedAt,
      version: unit.version,
      my:
        mine === undefined ? null : { role: mine.role, records_by_default: mine.recordsByDefault },
      members: unit.members.map((member) => ({
        account_id: member.accountId,
        employee_code: member.employeeCode,
        name: member.name,
        role: member.role,
        records_by_default: member.recordsByDefault,
      })),
    }
  })
}

import type { CompanyPersonnelSession } from "@open-base/core/company/personnel/domain/values/company-personnel-session.value"
import type { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import { z } from "zod"

const zAccountId = z.uuid().lowercase().brand<"AccountId">()

/** Company Actorを人事発令Applicationのsessionへ写像する。 */
export function toCompanyPersonnelSession(
  actor: CompanyActorValue,
): CompanyPersonnelSession | null {
  if (actor.employeeId === null) {
    return null
  }
  return {
    accountId: zAccountId.parse(actor.accountId),
    employeeId: actor.employeeId,
    hasPermission(permission) {
      return permission === "employee:lifecycle:apply" && actor.hasPermission("employee:write")
    },
  }
}

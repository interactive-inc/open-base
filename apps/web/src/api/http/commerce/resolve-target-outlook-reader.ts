import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"

type Actor = Readonly<{
  now: Date
  employeeId: EmployeeId
  permissionKeys: ReadonlySet<string>
}>

/** 見通しを読む人と、読む時刻、会社の日付、商談と受注を読む権限。 */
export function resolveTargetOutlookReader(c: Context<HonoEnv>, actor: Actor) {
  const asOf = actor.now.toISOString()
  const asOfDate = c.var.businessDateOf(asOf)
  const timeZone = c.env.COMPANY_TIME_ZONE

  if (timeZone === undefined) {
    throw new HTTPException(503, { message: "company_time_zone_unavailable" })
  }

  return {
    employeeId: actor.employeeId,
    asOf,
    asOfDate,
    timeZone,
    canReadSales:
      actor.permissionKeys.has("opportunity:read") && actor.permissionKeys.has("order:read"),
  }
}

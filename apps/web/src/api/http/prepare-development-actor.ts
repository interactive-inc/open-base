import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { prepareEmployedActor } from "@/api/http/prepare-employed-actor"
import { openCompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/operations/open-company-employee-directory"
import { restoreWorkforceId } from "@open-base/core/company/kernel/domain/definitions/workforce-id.definition"
import { resolveCompanyBusinessDate } from "@open-base/core/company/workforce/domain/definitions/resolve-company-business-date.definition"

export async function prepareDevelopmentActor(
  c: Context<HonoEnv>,
  permission: `${"development" | "meeting" | "survey" | "survey_response"}:${"read" | "write"}`,
) {
  const actor = await prepareEmployedActor(c, permission)
  if (
    !actor.permissionKeys.has(permission.replace(/:write$/, ":read")) ||
    (permission.startsWith("survey_response:") && !actor.permissionKeys.has("survey:read"))
  )
    throw new HTTPException(403, { message: "permission_required" })
  const today = resolveCompanyBusinessDate({
    timeZone: c.env.COMPANY_TIME_ZONE,
    now: actor.now.toISOString(),
  })
  if (today instanceof Error)
    throw new HTTPException(503, { message: "company_time_zone_unavailable" })
  const active = async (ids: string[]) => {
    const entries = await openCompanyEmployeeDirectory(c).findForEmployeeIds(
      ids.map((id) => restoreWorkforceId("employee", id)),
    )
    if (entries instanceof Error)
      throw new HTTPException(503, { message: "employee_directory_unavailable" })
    return entries.length === ids.length && entries.every((e) => e.employment?.status === "ACTIVE")
  }
  return { ...actor, today, active }
}

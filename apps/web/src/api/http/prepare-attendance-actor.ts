import { resolveCompanyBusinessDate } from "@open-base/core/company/workforce/domain/definitions/resolve-company-business-date.definition"
import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { prepareEmployedActor } from "@/api/http/prepare-employed-actor"
import { verifyApprovedSubmission } from "@open-base/core/system/workflow/interface/operations/verify-approved-submission"
import { requestControls } from "@/lib/http/request-controls"

export async function prepareAttendanceActor(
  c: Context<HonoEnv>,
  permission: `${"shift" | "schedule" | "leave"}:${"read" | "write"}`,
) {
  const actor = await prepareEmployedActor(c, permission)
  if (!actor.permissionKeys.has(permission.replace(/:write$/, ":read")))
    throw new HTTPException(403, { message: "permission_required" })
  const procedure =
    permission === "shift:write"
      ? c.env.SHIFT_APPROVAL_PROCEDURE
      : permission === "schedule:write"
        ? c.env.SCHEDULE_APPROVAL_PROCEDURE
        : undefined
  const authorize = async (number: number, submittedAt: string) => {
    const result = await verifyApprovedSubmission(
      { env: { DB: actor.db } },
      {
        procedure,
        number,
        author: actor.accountId,
        submittedAt,
        accountId: actor.accountId,
        at: actor.now,
      },
    )
    if (result === "approval_unavailable")
      throw new HTTPException(503, { message: "attendance_approval_unavailable" })
    if (result === "approval_invalid")
      throw new HTTPException(409, { message: "attendance_approval_invalid" })
    requestControls.mark(c, "approval")
    return result
  }
  const zone = c.env.COMPANY_TIME_ZONE
  if (
    !zone ||
    resolveCompanyBusinessDate({ timeZone: zone, now: actor.now.toISOString() }) instanceof Error
  )
    throw new HTTPException(503, { message: "company_time_zone_unavailable" })
  return { ...actor, zone, authorize }
}

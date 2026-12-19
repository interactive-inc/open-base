import { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import { resolveCompanyBusinessDate } from "@open-base/core/company/workforce/domain/definitions/resolve-company-business-date.definition"
import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { prepareEmployedActor } from "@/api/http/prepare-employed-actor"
import { openSystemProposals } from "@open-base/core/system/workflow/interface/operations/open-system-proposals"
import { prepareSystemCaseReadGuard } from "@open-base/core/system/workflow/interface/operations/prepare-system-case-read-guard"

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
    const unavailable = () => new HTTPException(503, { message: "attendance_approval_unavailable" })
    const invalid = () => new HTTPException(409, { message: "attendance_approval_invalid" })
    if (!procedure) throw unavailable()
    const { db, accountId, now } = actor
    const env = { DB: db }
    const query = openSystemProposals({ env, visibleCompletionOperationKeys: [null] })
    const initial = await query.findByNumber(number)
    if (initial instanceof Error) throw unavailable()
    if (!initial) throw invalid()
    const guard = await prepareSystemCaseReadGuard(
      { env },
      { caseId: initial.caseId, accountId, at: now },
    )
    if (guard instanceof Error) throw unavailable()
    const proposal = await query.findByNumber(number)
    if (proposal instanceof Error) throw unavailable()
    if (!proposal || proposal.caseId !== initial.caseId || proposal.number !== number)
      throw invalid()
    const decisions = await query.listAttestations(proposal.caseId)
    if (decisions instanceof Error) throw unavailable()
    const approval = ApprovedSubmission.verify({
      proposal,
      decisions,
      author: accountId,
      submittedAt,
      procedure,
    })
    if (!approval) throw invalid()
    return { approval, guard: guard(now) }
  }
  const zone = c.env.COMPANY_TIME_ZONE
  if (
    !zone ||
    resolveCompanyBusinessDate({ timeZone: zone, now: actor.now.toISOString() }) instanceof Error
  )
    throw new HTTPException(503, { message: "company_time_zone_unavailable" })
  return { ...actor, zone, authorize }
}

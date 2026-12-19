import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { prepareEmployedActor } from "@/api/http/prepare-employed-actor"
import { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import { openSystemProposals } from "@open-base/core/system/workflow/interface/operations/open-system-proposals"
import { prepareSystemCaseReadGuard } from "@open-base/core/system/workflow/interface/operations/prepare-system-case-read-guard"
import { openCompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/operations/open-company-employee-directory"
import { restoreWorkforceId } from "@open-base/core/company/kernel/domain/definitions/workforce-id.definition"
import { resolveCompanyBusinessDate } from "@open-base/core/company/workforce/domain/definitions/resolve-company-business-date.definition"

/**
 * 採用の主体。在籍と採用の権限をSystemとCompanyで確かめ、選考に関わる人かは採用の側が求人の版で
 * 確かめる。内定の承認はSystemの申請と判断で、引き渡し先の従業員はCompanyの公開の名簿で確かめる。
 */
export async function prepareRecruitmentActor(
  c: Context<HonoEnv>,
  permission: "recruitment:read" | "recruitment:write" | "recruitment:erase",
) {
  const actor = await prepareEmployedActor(c, permission)
  if (permission === "recruitment:write" && !actor.permissionKeys.has("recruitment:read"))
    throw new HTTPException(403, { message: "permission_required" })
  const today = resolveCompanyBusinessDate({
    timeZone: c.env.COMPANY_TIME_ZONE,
    now: actor.now.toISOString(),
  })
  if (today instanceof Error)
    throw new HTTPException(503, { message: "company_time_zone_unavailable" })
  const directory = async (ids: readonly string[]) => {
    const entries = await openCompanyEmployeeDirectory(c).findForEmployeeIds(
      ids.map((id) => restoreWorkforceId("employee", id)),
    )
    if (entries instanceof Error)
      throw new HTTPException(503, { message: "employee_directory_unavailable" })
    return entries
  }
  const active = async (ids: string[]) => {
    const entries = await directory(ids)
    return entries.length === ids.length && entries.every((e) => e.employment?.status === "ACTIVE")
  }
  const employeeExists = async (id: string) => (await directory([id])).length === 1
  const procedure = c.env.RECRUITMENT_OFFER_PROCEDURE
  const authorize = async (number: number, author: string, submittedAt: string) => {
    const unavailable = () =>
      new HTTPException(503, { message: "recruitment_approval_unavailable" })
    const invalid = () => new HTTPException(409, { message: "recruitment_offer_approval_invalid" })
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
      author,
      submittedAt,
      procedure,
    })
    if (!approval) throw invalid()
    return { approval, guard: guard(now) }
  }
  return { ...actor, today, active, employeeExists, authorize }
}

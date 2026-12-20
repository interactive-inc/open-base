import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { prepareEmployedActor } from "@/api/http/prepare-employed-actor"
import { verifyApprovedSubmission } from "@open-base/core/system/workflow/interface/operations/verify-approved-submission"
import { requestControls } from "@/lib/http/request-controls"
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
    const result = await verifyApprovedSubmission(
      { env: { DB: actor.db } },
      { procedure, number, author, submittedAt, accountId: actor.accountId, at: actor.now },
    )
    if (result === "approval_unavailable")
      throw new HTTPException(503, { message: "recruitment_approval_unavailable" })
    if (result === "approval_invalid")
      throw new HTTPException(409, { message: "recruitment_offer_approval_invalid" })
    requestControls.mark(c, "approval")
    return result
  }
  return { ...actor, today, active, employeeExists, authorize }
}

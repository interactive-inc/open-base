import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { prepareEmployedActor } from "@/api/http/prepare-employed-actor"
import { resolveCompanyBusinessDate } from "@open-base/core/company/workforce/domain/definitions/resolve-company-business-date.definition"
import { restoreWorkforceId } from "@open-base/core/company/kernel/domain/definitions/workforce-id.definition"
import { openCompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/operations/open-company-employee-directory"
import { readOpenProject } from "@open-base/core/work/project/interface/queries/read-open-project"
import { requireOpenProject } from "@open-base/core/work/project/interface/queries/require-open-project"
import type { PlanPhasePreparation } from "@open-base/core/work/plan/application/save-plan-phase"
import type { PlanReportPreparation } from "@open-base/core/work/plan/application/save-plan-report"

export type PlanPermission = "plan:read" | "plan:write" | "plan:report"

/**
 * 工程と作業報告の主体。在籍と権限をSystemとCompanyで確かめ、担当者の在籍はCompanyの名簿で今日の状態を確かめる。
 * 案件の状態は案件の公開操作で読み、同じ条件の文を保存と同じバッチに並べるので、読んだ後に締めた案件には書き込まない。
 * 案件の機能が無効なら、前提の機能の検査で工程の機能も無効になる。
 */
export async function preparePlanActor(c: Context<HonoEnv>, permission: PlanPermission) {
  const actor = await prepareEmployedActor(c, permission)
  const today = resolveCompanyBusinessDate({
    timeZone: c.env.COMPANY_TIME_ZONE,
    now: actor.now.toISOString(),
  })
  if (today instanceof Error)
    throw new HTTPException(503, { message: "company_time_zone_unavailable" })

  const areActiveEmployees = async (employeeIds: readonly string[]) => {
    const entries = await openCompanyEmployeeDirectory({
      env: c.env,
      asOf: today,
    }).findForEmployeeIds(employeeIds.map((id) => restoreWorkforceId("employee", id)))
    if (entries instanceof Error)
      throw new HTTPException(503, { message: "employee_directory_unavailable" })
    const active = new Set<string>(
      entries.flatMap((entry) => (entry.employment?.status === "ACTIVE" ? [entry.id] : [])),
    )
    return employeeIds.every((id) => active.has(id))
  }

  const plan: PlanPhasePreparation & PlanReportPreparation = {
    employeeId: actor.employeeId,
    today,
    areActiveEmployees,
    isOpenProject: (projectId) => readOpenProject(actor, projectId),
    requireOpenProject: (projectId) => requireOpenProject(actor.db, projectId),
  }
  return { ...actor, today, plan }
}

import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { prepareEmployedActor } from "@/api/http/prepare-employed-actor"
import { prepareObjectiveViewer } from "@/api/http/prepare-objective-viewer"
import { resolveCompanyBusinessDate } from "@open-base/core/company/workforce/domain/definitions/resolve-company-business-date.definition"
import { restoreWorkforceId } from "@open-base/core/company/kernel/domain/definitions/workforce-id.definition"
import { openCompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/operations/open-company-employee-directory"
import { openOrganizationUnits } from "@open-base/core/company/organization/interface/operations/open-organization-units"
import { requireObjectiveUnreferenced as requireUnreferencedByProjects } from "@open-base/core/work/project/interface/queries/require-objective-unreferenced"
import { requireObjectiveUnreferenced as requireUnreferencedByTargets } from "@open-base/core/commerce/target/interface/queries/require-objective-unreferenced"

export type ObjectivePermission = "objective:read" | "objective:write" | "objective:record"

/**
 * 会社目標と指標の主体。在籍と権限をSystemとCompanyで確かめ、閲覧の範囲を決める今日の主務の組織をCompanyの名簿で読む。
 * 担当の組織はCompanyの組織の公開操作で、責任者と閲覧者の在籍はCompanyの名簿で今日の状態を確かめる。
 * 読んだ後にCompanyのアカウントの対応が変われば、主体の準備で作った検査が保存のバッチを取り消す。
 * 目標を消すときは、案件と営業目標の公開の文で、どの版もその目標を指していないことを削除と同じバッチで確かめる。
 */
export async function prepareObjectiveActor(c: Context<HonoEnv>, permission: ObjectivePermission) {
  const actor = await prepareEmployedActor(c, permission)
  if (!actor.permissionKeys.has("objective:read"))
    throw new HTTPException(403, { message: "permission_required" })
  const today = resolveCompanyBusinessDate({
    timeZone: c.env.COMPANY_TIME_ZONE,
    now: actor.now.toISOString(),
  })
  if (today instanceof Error)
    throw new HTTPException(503, { message: "company_time_zone_unavailable" })
  const viewer = await prepareObjectiveViewer(c, actor.employeeId, today)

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

  /** 組織の単位が今日の期間の中にあるか。期間の終わりの日はその日を含まない。 */
  const isActiveOrganization = async (organizationUnitId: string) => {
    const read = await openOrganizationUnits(c).readSnapshot(today)
    if (!read.ok) throw new HTTPException(503, { message: "organization_unavailable" })
    return read.snapshot.units.some(
      (unit) =>
        unit.organizationUnitId === organizationUnitId &&
        !unit.isVoid &&
        unit.startsOn <= today &&
        (unit.endsOn === null || today < unit.endsOn),
    )
  }

  return {
    ...actor,
    today,
    viewer,
    objective: { viewer, isActiveOrganization, areActiveEmployees },
    indicator: { viewer },
    measurement: { today, viewer },
    deletion: {
      viewer,
      unreferenced: (objectiveId: string) => [
        requireUnreferencedByProjects(actor.db, objectiveId),
        requireUnreferencedByTargets(actor.db, objectiveId),
      ],
    },
  }
}

import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { prepareEmployedActor } from "@/api/http/prepare-employed-actor"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"
import { resolveCompanyBusinessDate } from "@open-base/core/company/workforce/domain/definitions/resolve-company-business-date.definition"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/definitions/calendar-date.definition"
import { restoreWorkforceId } from "@open-base/core/company/kernel/domain/definitions/workforce-id.definition"
import { openCompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/operations/open-company-employee-directory"
import { requireActiveContract } from "@open-base/core/commerce/contract/interface/queries/require-active-contract"
import type { LicenseContract } from "@open-base/core/asset/license/domain/license-command"

/** 割当を持つ従業員の在籍。在籍していなければ、休職と退職を区別せずに `inactive` とする。 */
export type LicenseHolderEmployment = "active" | "inactive"

/**
 * ソフトウェアの契約と割当の主体。在籍と権限をSystemとCompanyで確かめる。担当者と割り当てる従業員の在籍は
 * Companyの名簿で読み、読んだ後にCompanyが変われば主体の準備で作った検査が保存のバッチを取り消す。
 * 契約の版は契約の台帳の公開操作で、版の追記と同じバッチで確かめる。
 */
export async function prepareLicenseActor(
  c: Context<HonoEnv>,
  permission: "license:read" | "license:write",
) {
  const actor = await prepareEmployedActor(c, permission)
  if (!actor.permissionKeys.has("license:read"))
    throw new HTTPException(403, { message: "permission_required" })
  const today = resolveCompanyBusinessDate({
    timeZone: c.env.COMPANY_TIME_ZONE,
    now: actor.now.toISOString(),
  })
  if (today instanceof Error)
    throw new HTTPException(503, { message: "company_time_zone_unavailable" })
  const disabled = resolveDisabledFeatureKeys({
    enabledOptInApps: c.env.ENABLED_OPT_IN_APPS,
    disabledDefaultApps: c.env.DISABLED_DEFAULT_APPS,
  })

  /** 指定の日の在籍を従業員ごとに読む。名簿に無い従業員も在籍していないとみなす。 */
  const employment = async (employeeIds: readonly string[], asOf: CalendarDate) => {
    const entries = await openCompanyEmployeeDirectory({ env: c.env, asOf }).findForEmployeeIds(
      employeeIds.map((id) => restoreWorkforceId("employee", id)),
    )
    if (entries instanceof Error)
      throw new HTTPException(503, { message: "employee_directory_unavailable" })
    const active = new Set<string>(
      entries.flatMap((entry) => (entry.employment?.status === "ACTIVE" ? [entry.id] : [])),
    )
    return new Map<string, LicenseHolderEmployment>(
      employeeIds.map((id) => [id, active.has(id) ? "active" : "inactive"]),
    )
  }
  const isActiveEmployee = async (employeeId: string) =>
    (await employment([employeeId], today)).get(employeeId) === "active"

  const contract = (reference: LicenseContract) => {
    if (disabled.includes("contract") || !actor.permissionKeys.has("contract:read"))
      throw new HTTPException(403, { message: "contract_reference_forbidden" })
    return [requireActiveContract(actor.db, reference, reference.counterparty_id, today)]
  }

  return {
    ...actor,
    today,
    employment,
    license: { isActiveEmployee, contract },
    assignment: { today, employeeId: actor.employeeId, isActiveEmployee },
  }
}

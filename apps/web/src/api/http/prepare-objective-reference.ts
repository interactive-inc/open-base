import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"
import { prepareObjectiveViewer } from "@/api/http/prepare-objective-viewer"
import { resolveCompanyBusinessDate } from "@open-base/core/company/workforce/domain/definitions/resolve-company-business-date.definition"
import { requireVisibleObjective } from "@open-base/core/goal/objective/interface/queries/require-visible-objective"

/**
 * 他の業務が上位の目標を参照するときの検査。目標の機能が有効で、記録する人が目標の参照権限を持つときだけ参照でき、
 * 目標の公開操作が、指定の版があり、最新の版が有効で、その人の閲覧の範囲に入ることを保存と同じバッチで確かめる。
 */
export function prepareObjectiveReference(
  c: Context<HonoEnv>,
  actor: Readonly<{
    db: D1Database
    permissionKeys: ReadonlySet<string>
    employeeId: string
    now: Date
  }>,
) {
  return async (reference: Readonly<{ id: string; revision: number }>) => {
    const disabled = resolveDisabledFeatureKeys({
      enabledOptInApps: c.env.ENABLED_OPT_IN_APPS,
      disabledDefaultApps: c.env.DISABLED_DEFAULT_APPS,
    })
    if (disabled.includes("objective") || !actor.permissionKeys.has("objective:read"))
      throw new HTTPException(403, { message: "objective_reference_forbidden" })
    const today = resolveCompanyBusinessDate({
      timeZone: c.env.COMPANY_TIME_ZONE,
      now: actor.now.toISOString(),
    })
    if (today instanceof Error)
      throw new HTTPException(503, { message: "company_time_zone_unavailable" })
    const viewer = await prepareObjectiveViewer(c, actor.employeeId, today)
    return requireVisibleObjective(actor.db, reference, viewer)
  }
}

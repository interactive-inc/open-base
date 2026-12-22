import { RequireObjectiveUnreferencedByTargets } from "@open-base/core/commerce/target/interface/queries/require-objective-unreferenced-by-targets"
import { RequireObjectiveUnreferencedByProjects } from "@open-base/core/work/project/interface/queries/require-objective-unreferenced-by-projects"
import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"
import { RequireVisibleObjective } from "@open-base/core/goal/objective/interface/queries/require-visible-objective"

/**
 * 他の業務が上位の目標を参照するときの検査。目標の機能が有効で、記録する人が目標の参照権限を持つときだけ参照でき、
 * 目標の公開操作が、指定の版があり、最新の版が有効で、その人の閲覧の範囲に入ることを保存と同じバッチで確かめる。
 */
export function objectiveReference(
  c: Context<HonoEnv>,
  actor: Readonly<{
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
    const today = c.var.businessDateOf(actor.now.toISOString())
    const viewer = await c.var.employees.primaryAssignmentOn(actor.employeeId, today)
    return new RequireVisibleObjective(c).execute(reference, viewer)
  }
}

export function objectiveDeletionGuards(c: Context<HonoEnv>, id: string) {
  const projects = new RequireObjectiveUnreferencedByProjects(c)
  const targets = new RequireObjectiveUnreferencedByTargets(c)
  return [projects.execute(id), targets.execute(id)]
}

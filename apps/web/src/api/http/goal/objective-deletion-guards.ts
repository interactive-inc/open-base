import type { Context } from "@open-base/core/lib/database/execution-context"
import { RequireObjectiveUnreferencedByTargets } from "@open-base/core/commerce/target/interface/queries/require-objective-unreferenced-by-targets"
import { RequireObjectiveUnreferencedByProjects } from "@open-base/core/work/project/interface/queries/require-objective-unreferenced-by-projects"

/**
 * 目標を消すときに、案件と営業目標の公開の文で、どの版もその目標を指していないことを削除と同じバッチで確かめる。業務
 * context同士は直接依存しないため、合成側が並べる。
 */
export function objectiveDeletionGuards(c: Context, id: string) {
  const projects = new RequireObjectiveUnreferencedByProjects(c)
  const targets = new RequireObjectiveUnreferencedByTargets(c)
  return [projects.execute({ objectiveId: id }), targets.execute({ objectiveId: id })]
}

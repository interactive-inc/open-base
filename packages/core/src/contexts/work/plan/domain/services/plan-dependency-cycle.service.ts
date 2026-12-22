/** 依存の判定に使う工程の形。`depends_on` は前に終える工程。 */
export type PlanDependencyNode = Readonly<{ id: string; depends_on: readonly string[] }>

export class PlanDependencyCycleService {
  /**
   * 工程 `changed` の前の工程を `changed.depends_on` に置き換えたときに、依存が循環するか。前の工程から依存をたどって
   * `changed` に戻れれば循環とする。取り消した工程の依存もたどる。データベースの trigger も同じ条件で拒否する。
   */
  createsPlanDependencyCycle(
    phases: ReadonlyArray<PlanDependencyNode>,
    changed: PlanDependencyNode,
  ) {
    const edges = new Map(phases.map((phase) => [phase.id, phase.depends_on]))

    edges.set(changed.id, changed.depends_on)

    const seen = new Set<string>()
    const stack = [...changed.depends_on]

    while (stack.length > 0) {
      const current = stack.pop()!

      if (current === changed.id) {
        return true
      }

      if (seen.has(current)) {
        continue
      }

      seen.add(current)
      stack.push(...(edges.get(current) ?? []))
    }

    return false
  }
}

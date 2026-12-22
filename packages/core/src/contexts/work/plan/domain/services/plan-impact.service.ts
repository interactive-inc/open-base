/** 影響の判定に使う工程の形。 */
export type PlanImpactNode = Readonly<{
  id: string
  parent_id: string | null
  depends_on: readonly string[]
  status: "active" | "cancelled"
  starts_on: string
}>

/** 遅れが伝わる関係。`dependency` は前の工程が遅れた後の工程、`parent` は子の工程が遅れた親の工程。 */
type PlanImpactRelation = "dependency" | "parent"

type PlanImpact = Readonly<{
  id: string
  /** 遅れた工程から数えた段数。 */
  distance: number
  /** 遅れを伝えた工程。 */
  via: string
  relation: PlanImpactRelation
}>

export class PlanImpactService {
  /**
   * 工程が遅れたときに影響を受ける工程を、近い順に一覧する。遅れは前の工程から後の工程へ、子の工程から親の工程へ伝わる。
   * 取り消した工程は行わないので、一覧に入れず、遅れも伝えない。予定の日付は動かさず、どれだけ遅れるかは計算しない。
   */
  listAffectedPlanPhases(phases: ReadonlyArray<PlanImpactNode>, delayedId: string): PlanImpact[] {
    const active = new Map(
      phases.filter((phase) => phase.status === "active").map((phase) => [phase.id, phase]),
    )

    if (!active.has(delayedId)) {
      return []
    }

    const successors = new Map<string, string[]>()

    for (const phase of active.values()) {
      for (const predecessor of phase.depends_on) {
        successors.set(predecessor, [...(successors.get(predecessor) ?? []), phase.id])
      }
    }

    const found = new Map<string, PlanImpact>()
    let frontier = [delayedId]

    for (let distance = 1; frontier.length > 0; distance += 1) {
      const next: string[] = []

      for (const id of frontier) {
        const parent = active.get(id)?.parent_id

        const reached: Array<readonly [string, PlanImpactRelation]> = [
          ...(successors.get(id) ?? []).map((successor) => [successor, "dependency"] as const),
          ...(parent ? [[parent, "parent"] as const] : []),
        ]

        for (const entry of reached) {
          if (entry[0] === delayedId || found.has(entry[0]) || !active.has(entry[0])) {
            continue
          }

          found.set(entry[0], { id: entry[0], distance, via: id, relation: entry[1] })
          next.push(entry[0])
        }
      }

      frontier = next
    }

    return [...found.values()].sort(
      (left, right) =>
        left.distance - right.distance ||
        active.get(left.id)!.starts_on.localeCompare(active.get(right.id)!.starts_on) ||
        left.id.localeCompare(right.id),
    )
  }
}

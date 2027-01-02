import { ConflictError } from "@open-base/core/lib/errors"
import type { PlanPhaseEntity } from "@open-base/core/delivery/plan/domain/entities/plan-phase.entity"

/** 一つの案件に作れる工程と節目の数の上限。取り消したものも数える。 */
const MAX_PHASES = 300

/** 工程の依存。`depends_on` は前に終える工程。 */
type Dependency = Readonly<{ id: string; depends_on: readonly string[] }>

type Impact = Readonly<{
  phase: PlanPhaseEntity
  /** 遅れた工程から数えた段数。 */
  distance: number
  /** 遅れを伝えた工程。 */
  via: string
  /** 遅れが伝わる関係。`dependency` は前の工程が遅れた後の工程、`parent` は子の工程が遅れた親の工程。 */
  relation: "dependency" | "parent"
}>

type Props = Readonly<{
  /** 案件の工程と節目の最新の版。取り消したものも含める。 */
  phases: readonly PlanPhaseEntity[]
}>

/** 一つの案件の工程の木と依存。上限を超えて読んだ工程は使わず、読み切れなかったことを残す。 */
export class PlanGraphValue {
  readonly phases
  readonly truncated

  constructor(props: Props) {
    this.phases = Object.freeze(props.phases.slice(0, MAX_PHASES))
    this.truncated = props.phases.length > MAX_PHASES
    Object.freeze(this)
  }

  /** 上限を超えたことを見分けるために読む工程の数。 */
  static get readLimit() {
    return MAX_PHASES + 1
  }

  /** これ以上の工程を足せないか。 */
  get isFull() {
    return this.phases.length >= MAX_PHASES
  }

  find(id: string): PlanPhaseEntity | null {
    return this.phases.find((phase) => phase.id === id) ?? null
  }

  hasActiveChildren(id: string) {
    return this.phases.some((phase) => phase.version.parent_id === id && phase.status === "active")
  }

  /**
   * 工程 `changed` の前の工程を `changed.depends_on` に置き換えたときに、依存が循環するか。前の工程から依存をたどって
   * `changed` に戻れれば循環とする。取り消した工程の依存もたどる。データベースの trigger も同じ条件で拒否する。
   */
  isCyclicWith(changed: Dependency) {
    const edges = new Map(this.phases.map((phase) => [phase.id, phase.version.depends_on]))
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

  /**
   * 工程を全ての版ごと消せない理由。消せるなら null。子の工程（取り消したものも含む）、最新の版で前に置く工程、最新の
   * 版で指す作業報告が残る工程は消さない。消すと木と依存と報告が、無い工程を指すことになるため。先に子と報告を消すか
   * 移し、依存を外してから消す。データベースの trigger も同じ条件で拒否する。
   */
  refuseDeletion(id: string, hasReports: boolean): ConflictError | null {
    const others = this.phases.filter((phase) => phase.id !== id)

    if (others.some((phase) => phase.version.parent_id === id)) {
      return new ConflictError("plan_phase_has_children")
    }

    if (others.some((phase) => phase.version.depends_on.includes(id))) {
      return new ConflictError("plan_phase_has_dependents")
    }

    return hasReports ? new ConflictError("plan_phase_has_reports") : null
  }

  /**
   * 工程が遅れたときに影響を受ける工程を、近い順に一覧する。遅れは前の工程から後の工程へ、子の工程から親の工程へ伝わる。
   * 取り消した工程は行わないので、一覧に入れず、遅れも伝えない。予定の日付は動かさず、どれだけ遅れるかは計算しない。
   */
  affectedByDelayOf(delayedId: string): Impact[] {
    const active = new Map(
      this.phases.filter((phase) => phase.status === "active").map((phase) => [phase.id, phase]),
    )

    if (!active.has(delayedId)) {
      return []
    }

    const successors = new Map<string, string[]>()

    for (const phase of active.values()) {
      for (const predecessor of phase.version.depends_on) {
        successors.set(predecessor, [...(successors.get(predecessor) ?? []), phase.id])
      }
    }

    const found = new Map<string, Impact>()
    let frontier = [delayedId]

    for (let distance = 1; frontier.length > 0; distance += 1) {
      const next: string[] = []

      for (const id of frontier) {
        const parent = active.get(id)?.version.parent_id

        const reached: Array<Readonly<{ id: string; relation: Impact["relation"] }>> = [
          ...(successors.get(id) ?? []).map((successor) => ({
            id: successor,
            relation: "dependency" as const,
          })),
          ...(parent ? [{ id: parent, relation: "parent" as const }] : []),
        ]

        for (const entry of reached) {
          const phase = active.get(entry.id)

          if (!phase || entry.id === delayedId || found.has(entry.id)) {
            continue
          }

          found.set(entry.id, { phase, distance, via: id, relation: entry.relation })
          next.push(entry.id)
        }
      }

      frontier = next
    }

    return [...found.values()].sort(
      (left, right) =>
        left.distance - right.distance ||
        left.phase.version.starts_on.localeCompare(right.phase.version.starts_on) ||
        left.phase.id.localeCompare(right.phase.id),
    )
  }
}

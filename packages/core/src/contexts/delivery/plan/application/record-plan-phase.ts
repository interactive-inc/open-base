import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { PlanPhaseChangeValue } from "@open-base/core/delivery/plan/domain/values/plan-phase-change.value"
import type { PlanPhaseRepository } from "@open-base/core/delivery/plan/infrastructure/repositories/plan-phase.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { PlanPhaseEntity } from "@open-base/core/delivery/plan/domain/entities/plan-phase.entity"

type Deps = Readonly<{
  phasesRepository: PlanPhaseRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  project_id: string
  parent_id: string | null
  kind: "phase" | "milestone"
  name: string
  description: string
  assignee_id: string | null
  starts_on: string
  ends_on: string
  progress: "not_started" | "in_progress" | "done"
  action: "register" | "revise" | "cancel"
  reason: string
  depends_on?: string[] | undefined
  dependency_rules?:
    | {
        phase_id: string
        relation: "finish_start" | "start_start" | "finish_finish" | "start_finish"
        lag_days: number
      }[]
    | undefined
  key: string
  /** 担当者が今日在籍しているか。担当者を置かない工程では使わない。 */
  isAssigneeActive: boolean
  /** 工程の案件が予定か進行中か。版のある工程では、保存済みの版の案件について渡す。 */
  isProjectOpen: boolean
}>

/**
 * 工程か節目の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。案件は予定か進行中に限り、
 * 新しく前に置く工程は同じ案件の有効な工程に限る。依存の循環はここと trigger の両方で拒否する。同時の変更で循環ができかけた保存は、trigger が後の方を取り消す。
 */
export class RecordPlanPhase {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new PlanPhaseChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      project_id: props.project_id,
      parent_id: props.parent_id,
      kind: props.kind,
      name: props.name,
      description: props.description,
      assignee_id: props.assignee_id,
      starts_on: props.starts_on,
      ends_on: props.ends_on,
      depends_on: props.depends_on,
      dependency_rules: props.dependency_rules,
      progress: props.progress,
      action: props.action,
      reason: props.reason,
    })

    const loaded = await this.deps.phasesRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.version.equals(command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if (!props.isProjectOpen) {
      return new ConflictError("plan_project_unavailable")
    }

    const projectId = loaded.latest?.version.project_id ?? props.project_id
    const graph = await this.deps.phasesRepository.graph(projectId)

    if (graph.truncated) {
      return new ConflictError("plan_phase_limit")
    }

    const phase = loaded.latest
      ? loaded.latest.change(command)
      : PlanPhaseEntity.open(command, props.parent_id === null ? null : graph.find(props.parent_id))

    if (phase instanceof ApplicationError) {
      return phase
    }

    if (!loaded.latest && graph.isFull) {
      return new ConflictError("plan_phase_limit")
    }

    if (
      phase
        .dependenciesAddedTo(loaded.latest)
        .some((dependency) => graph.find(dependency)?.status !== "active")
    ) {
      return new ConflictError("plan_dependency_unavailable")
    }

    if (graph.isCyclicWith(command)) {
      return new ConflictError("plan_dependency_cycle")
    }

    if (props.action === "cancel" && graph.hasActiveChildren(props.id)) {
      return new ConflictError("plan_phase_has_children")
    }

    if (phase.assignsAnew(loaded.latest) && !props.isAssigneeActive) {
      return new ConflictError("plan_assignee_unavailable")
    }

    const result = await this.deps.phasesRepository.save(phase, props.key)

    if (result instanceof ApplicationError && result.code === "catalog_write_conflict") {
      const latestGraph = await this.deps.phasesRepository.graph(projectId)

      return latestGraph.isCyclicWith(command)
        ? new ConflictError("plan_dependency_cycle", undefined, { cause: result })
        : new ConflictError("plan_write_conflict", undefined, { cause: result })
    }

    return result
  }
}

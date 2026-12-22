import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { PlanPhaseChangeValue } from "@open-base/core/work/plan/domain/values/plan-phase-change.value"
import type { PlanPhaseRepository } from "@open-base/core/work/plan/infrastructure/repositories/plan-phase.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import { cycles } from "@open-base/core/work/plan/lib/phases/utils"
import { PlanPhaseEntity } from "@open-base/core/work/plan/domain/entities/plan-phase.entity"

type Deps = Readonly<{
  phasesRepository: PlanPhaseRepository
}> &
  PlanPhaseReferences<WriteEffect>

/** 合成側が Company の名簿と案件の公開操作から用意する。 */
export type PlanPhaseReferences<Effect extends object> = Readonly<{
  /** 指定の従業員が全員、今日在籍しているか。 */
  areActiveEmployees: (employeeIds: readonly string[]) => Promise<boolean>
  /** 案件が予定か進行中か。 */
  isOpenProject: (projectId: string) => Promise<boolean>
  /** 案件が予定か進行中であることを、保存と同じバッチで確かめる文。 */
  requireOpenProject: (projectId: string) => Effect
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
  key: string
}>

/**
 * 工程か節目の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。案件は予定か進行中に限り、
 * 保存と同じバッチで確かめるので、読んだ後に締めた案件には書き込まない。新しく前に置く工程は同じ案件の有効な工程に限り、
 * 依存の循環はここと trigger の両方で拒否する。同時の変更で循環ができかけた保存は、trigger が後の方を取り消す。
 */
export class RecordPlanPhase {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = { ...omitKeys(props, ["key"]), depends_on: props.depends_on ?? [] }
    const loaded = await this.deps.phasesRepository.load(command.id, props.key)
    const replay = loaded.replay
    const latest = loaded.latest

    if (replay) {
      const stored = omitKeys(replay.snapshot, ["depth", "status"])

      return sameJson(stored, command)
        ? { id: stored.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const projectId = latest?.project_id ?? command.project_id

    if (!(await this.deps.isOpenProject(projectId))) {
      return new ConflictError("plan_project_unavailable")
    }

    const graph = await this.deps.phasesRepository.graph(projectId)

    if (graph.truncated) {
      return new ConflictError("plan_phase_limit")
    }

    const parent =
      command.parent_id === null
        ? null
        : (graph.phases.find((phase) => phase.snapshot.id === command.parent_id)?.snapshot ?? null)

    const phase = PlanPhaseEntity.change(latest, command, parent)

    if (phase instanceof ApplicationError) {
      return phase
    }

    if (!latest && graph.phases.length >= PlanPhaseChangeValue.MAX_PLAN_PHASES) {
      return new ConflictError("plan_phase_limit")
    }

    const current = new Map(graph.phases.map((item) => [item.snapshot.id, item.snapshot]))

    if (phase.addedDependencies.some((id) => current.get(id)?.status !== "active")) {
      return new ConflictError("plan_dependency_unavailable")
    }

    if (cycles(graph, command)) {
      return new ConflictError("plan_dependency_cycle")
    }

    if (
      command.action === "cancel" &&
      graph.phases.some(
        (item) => item.snapshot.parent_id === command.id && item.snapshot.status === "active",
      )
    ) {
      return new ConflictError("plan_phase_has_children")
    }

    if (phase.checksAssignee && !(await this.deps.areActiveEmployees([command.assignee_id!]))) {
      return new ConflictError("plan_assignee_unavailable")
    }

    const result = await this.deps.phasesRepository.save(phase, props.key, [
      this.deps.requireOpenProject(projectId),
    ])

    if (result instanceof ApplicationError && result.code === "reference_unavailable") {
      return new ConflictError("plan_project_unavailable", undefined, { cause: result })
    }

    if (result instanceof ApplicationError && result.code === "catalog_write_conflict") {
      return cycles(await this.deps.phasesRepository.graph(projectId), command)
        ? new ConflictError("plan_dependency_cycle")
        : new ConflictError("plan_write_conflict")
    }

    return result
  }
}

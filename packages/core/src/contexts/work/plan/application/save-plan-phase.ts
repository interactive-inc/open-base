import {
  MAX_PLAN_PHASES,
  planPhaseCommandSchema,
  type PlanPhaseCommand,
} from "@open-base/core/work/plan/domain/plan-command"
import { PlanPhaseEntity } from "@open-base/core/work/plan/domain/entities/plan-phase.entity"
import { createsPlanDependencyCycle } from "@open-base/core/work/plan/domain/policies/plan-dependency-cycle.policy"
import type {
  PlanPhaseGraph,
  PlanPhaseRepository,
} from "@open-base/core/work/plan/infrastructure/repositories/plan-phase.repository"

type Context = Readonly<{ phases: Pick<PlanPhaseRepository, "load" | "graph" | "save"> }>

/** 合成側が Company の名簿と案件の公開操作から用意する。 */
export type PlanPhasePreparation = Readonly<{
  /** 指定の従業員が全員、今日在籍しているか。 */
  areActiveEmployees: (employeeIds: readonly string[]) => Promise<boolean>
  /** 案件が予定か進行中か。 */
  isOpenProject: (projectId: string) => Promise<boolean>
  /** 案件が予定か進行中であることを、保存と同じバッチで確かめる文。 */
  requireOpenProject: (projectId: string) => D1PreparedStatement
}>

const cycles = (graph: PlanPhaseGraph, command: PlanPhaseCommand) =>
  createsPlanDependencyCycle(
    graph.phases.map((phase) => phase.snapshot),
    command,
  )

/**
 * 工程か節目の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。案件は予定か進行中に限り、
 * 保存と同じバッチで確かめるので、読んだ後に締めた案件には書き込まない。新しく前に置く工程は同じ案件の有効な工程に限り、
 * 依存の循環はここと trigger の両方で拒否する。同時の変更で循環ができかけた保存は、trigger が後の方を取り消す。
 */
export async function savePlanPhase(
  c: Context,
  input: PlanPhaseCommand,
  key: string,
  preparation: PlanPhasePreparation,
) {
  const command = planPhaseCommandSchema.parse(input)
  const { replay, latest } = await c.phases.load(command.id, key)
  if (replay) {
    const { depth: _depth, status: _status, ...stored } = replay.snapshot
    return JSON.stringify(stored) === JSON.stringify(command)
      ? { id: stored.id, revision: replay.revision }
      : "idempotency_key_reused"
  }
  const projectId = latest?.project_id ?? command.project_id
  if (!(await preparation.isOpenProject(projectId))) return "plan_project_unavailable"
  const graph = await c.phases.graph(projectId)
  if (graph.truncated) return "plan_phase_limit"
  const parent =
    command.parent_id === null
      ? null
      : (graph.phases.find((phase) => phase.snapshot.id === command.parent_id)?.snapshot ?? null)
  const phase = PlanPhaseEntity.change(latest, command, parent)
  if (typeof phase === "string") return phase
  if (!latest && graph.phases.length >= MAX_PLAN_PHASES) return "plan_phase_limit"
  const current = new Map(graph.phases.map((item) => [item.snapshot.id, item.snapshot]))
  if (phase.addedDependencies.some((id) => current.get(id)?.status !== "active"))
    return "plan_dependency_unavailable"
  if (cycles(graph, command)) return "plan_dependency_cycle"
  if (
    command.action === "cancel" &&
    graph.phases.some(
      (item) => item.snapshot.parent_id === command.id && item.snapshot.status === "active",
    )
  )
    return "plan_phase_has_children"
  if (phase.checksAssignee && !(await preparation.areActiveEmployees([command.assignee_id!])))
    return "plan_assignee_unavailable"
  const result = await c.phases.save(phase, key, [preparation.requireOpenProject(projectId)])
  if (result === "reference_unavailable") return "plan_project_unavailable"
  if (result === "catalog_write_conflict")
    return cycles(await c.phases.graph(projectId), command)
      ? "plan_dependency_cycle"
      : "plan_write_conflict"
  return result
}

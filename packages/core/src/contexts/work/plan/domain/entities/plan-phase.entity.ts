import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { PlanPhaseChangeValue } from "@open-base/core/work/plan/domain/values/plan-phase-change.value"
import { z } from "zod"

export const planPhaseSnapshotSchema = PlanPhaseChangeValue.planPhaseFieldsSchema
  .extend({
    /** 木の中の段。親を持たない工程は1。登録した後は変えない。 */
    depth: z.number().int().min(1).max(PlanPhaseChangeValue.MAX_PLAN_DEPTH),
    status: z.enum(["active", "cancelled"]),
  })
  .refine(PlanPhaseChangeValue.isWellFormedPlanPhase, "invalid plan phase")
export type PlanPhaseSnapshot = z.infer<typeof planPhaseSnapshotSchema>

/** 取消で変えてはいけない内容。版の番号、操作、理由、段、状態を除く。 */
const content = (value: PlanPhaseChangeValue | PlanPhaseSnapshot) => {
  return JSON.stringify({
    id: value.id,
    project_id: value.project_id,
    parent_id: value.parent_id,
    kind: value.kind,
    name: value.name,
    description: value.description,
    assignee_id: value.assignee_id,
    starts_on: value.starts_on,
    ends_on: value.ends_on,
    depends_on: value.depends_on,
    progress: value.progress,
  })
}

type Props = Readonly<{
  id: string
  baseRevision: number
  projectId: string
  parentId: string | null
  kind: "phase" | "milestone"
  name: string
  description: string
  assigneeId: string | null
  startsOn: string
  endsOn: string
  dependsOn: string[]
  progress: "in_progress" | "not_started" | "done"
  action: "cancel" | "register" | "revise"
  reason: string
  depth: number
  status: "active" | "cancelled"
  addedDependencies: readonly string[]
  checksAssignee: boolean
}>

/**
 * 案件の工程か節目の版。案件、親の工程、種類、段は登録した後に変えない。取り消した工程には版を足さず、取消は内容を
 * 変えない。親は同じ案件の有効な工程に限り、節目は親にならない。
 */
export class PlanPhaseEntity {
  readonly id
  readonly baseRevision
  readonly projectId
  readonly parentId
  readonly kind
  readonly name
  readonly description
  readonly assigneeId
  readonly startsOn
  readonly endsOn
  readonly dependsOn
  readonly progress
  readonly action
  readonly reason
  readonly depth
  readonly status
  readonly addedDependencies
  readonly checksAssignee

  private constructor(props: Props) {
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.projectId = props.projectId
    this.parentId = props.parentId
    this.kind = props.kind
    this.name = props.name
    this.description = props.description
    this.assigneeId = props.assigneeId
    this.startsOn = props.startsOn
    this.endsOn = props.endsOn
    this.dependsOn = props.dependsOn
    this.progress = props.progress
    this.action = props.action
    this.reason = props.reason
    this.depth = props.depth
    this.status = props.status
    this.addedDependencies = props.addedDependencies
    this.checksAssignee = props.checksAssignee
    Object.freeze(this)
  }

  static change(
    previous: PlanPhaseSnapshot | null,
    input: PlanPhaseChangeValue,
    parent: PlanPhaseSnapshot | null,
  ): PlanPhaseEntity | ApplicationError {
    const next = new PlanPhaseChangeValue(input)

    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision) {
      return new ConflictError("plan_phase_revision_conflict")
    }

    if (previous && previous.status !== "active") {
      return new ConflictError("plan_phase_cancelled")
    }

    let depth = 1

    if (!previous) {
      if (next.action !== "register") {
        return new ConflictError("invalid_plan_phase_transition")
      }

      if (next.parent_id !== null) {
        if (
          !parent ||
          parent.id !== next.parent_id ||
          parent.project_id !== next.project_id ||
          parent.status !== "active" ||
          parent.kind !== "phase"
        ) {
          return new ConflictError("plan_parent_unavailable")
        }

        if (parent.depth >= PlanPhaseChangeValue.MAX_PLAN_DEPTH) {
          return new ConflictError("plan_hierarchy_too_deep")
        }

        depth = parent.depth + 1
      }
    } else {
      if (
        previous.id !== next.id ||
        next.action === "register" ||
        previous.project_id !== next.project_id ||
        previous.parent_id !== next.parent_id ||
        previous.kind !== next.kind
      ) {
        return new ConflictError("invalid_plan_phase_transition")
      }

      if (next.action === "cancel" && content(next) !== content(previous)) {
        return new ConflictError("invalid_plan_phase_transition")
      }

      depth = previous.depth
    }

    const before = new Set(previous?.depends_on ?? [])

    return new PlanPhaseEntity({
      id: next.id,
      baseRevision: next.expected_revision,
      projectId: next.project_id,
      parentId: next.parent_id,
      kind: next.kind,
      name: next.name,
      description: next.description,
      assigneeId: next.assignee_id,
      startsOn: next.starts_on,
      endsOn: next.ends_on,
      dependsOn: next.depends_on,
      progress: next.progress,
      action: next.action,
      reason: next.reason,
      depth,
      status: next.action === "cancel" ? ("cancelled" as const) : ("active" as const),
      addedDependencies: next.depends_on.filter((phaseId) => !before.has(phaseId)),
      checksAssignee:
        next.action !== "cancel" &&
        next.assignee_id !== null &&
        previous?.assignee_id !== next.assignee_id,
    })
  }
}

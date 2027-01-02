import { type ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { PlanPhaseChangeValue } from "@open-base/core/delivery/plan/domain/values/plan-phase-change.value"

/** 工程の木の深さの上限。親を持たない工程を1段目とする。 */
const MAX_DEPTH = 3

type Props = Readonly<{
  version: PlanPhaseChangeValue
  /** 木の中の段。親を持たない工程は1。登録した後は変えない。 */
  depth: number
}>

/**
 * 案件の工程か節目の版。案件、親の工程、種類、段は登録した後に変えない。取り消した工程には版を足さず、取消は内容を
 * 変えない。親は同じ案件の有効な工程に限り、節目は親にならない。
 */
export class PlanPhaseEntity {
  readonly version
  readonly depth

  constructor(props: Props) {
    this.version = props.version
    this.depth = props.depth
    Object.freeze(this)
  }

  /** 最初の版。`parent` は送られた親の工程の最新の版で、案件に無ければ null。 */
  static open(
    command: PlanPhaseChangeValue,
    parent: PlanPhaseEntity | null,
  ): PlanPhaseEntity | ApplicationError {
    if (command.expected_revision !== 0) {
      return new ConflictError("plan_phase_revision_conflict")
    }

    if (command.action !== "register") {
      return new ConflictError("invalid_plan_phase_transition")
    }

    if (command.parent_id === null) {
      return new PlanPhaseEntity({ version: command, depth: 1 })
    }

    if (
      !parent ||
      parent.id !== command.parent_id ||
      parent.version.project_id !== command.project_id ||
      parent.status !== "active" ||
      parent.version.kind !== "phase"
    ) {
      return new ConflictError("plan_parent_unavailable")
    }

    if (parent.depth >= MAX_DEPTH) {
      return new ConflictError("plan_hierarchy_too_deep")
    }

    return new PlanPhaseEntity({ version: command, depth: parent.depth + 1 })
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  get status() {
    return this.version.action === "cancel" ? "cancelled" : "active"
  }

  /** 次の版。 */
  change(command: PlanPhaseChangeValue): PlanPhaseEntity | ApplicationError {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("plan_phase_revision_conflict")
    }

    if (this.status !== "active") {
      return new ConflictError("plan_phase_cancelled")
    }

    if (
      command.id !== this.id ||
      command.action === "register" ||
      command.project_id !== this.version.project_id ||
      command.parent_id !== this.version.parent_id ||
      command.kind !== this.version.kind ||
      (command.action === "cancel" && !command.hasSameContent(this.version))
    ) {
      return new ConflictError("invalid_plan_phase_transition")
    }

    return new PlanPhaseEntity({ version: command, depth: this.depth })
  }

  /** 前の版に無く、新しく前に置く工程。 */
  dependenciesAddedTo(previous: PlanPhaseEntity | null) {
    return this.version.depends_on.filter((id) => !previous?.version.depends_on.includes(id))
  }

  /** 前の版と違う担当者を置くか。取消では担当者の在籍を問わない。 */
  assignsAnew(previous: PlanPhaseEntity | null) {
    return (
      this.version.action !== "cancel" &&
      this.version.assignee_id !== null &&
      previous?.version.assignee_id !== this.version.assignee_id
    )
  }
}

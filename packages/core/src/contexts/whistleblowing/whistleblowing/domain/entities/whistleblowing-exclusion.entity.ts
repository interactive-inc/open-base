import { ConflictError, ForbiddenError, type ApplicationError } from "@open-base/core/lib/errors"
import { sameJson } from "@open-base/core/lib/utils"
import type { WhistleblowingExclusionValue } from "@open-base/core/whistleblowing/whistleblowing/domain/values/whistleblowing-exclusion.value"

/** 版を記録する担当者。合成側が確かめて渡す。 */
type Recorder = Readonly<{
  /** 記録する担当者の従業員。 */
  actorEmployeeId: string
  decidedByHuman: boolean
}>

/** 最初の版を記録する前に、読んで確かめた事実。 */
type OpeningFacts = Readonly<{
  /** 外す従業員が、取り下げも解除もしていない指定（案を含む）を持つか。 */
  targetDesignated: boolean
  /** 同じ通報で同じ従業員を外したまま取り消していない、別の記録があるか。 */
  openExists: boolean
}>

type Props = Readonly<{
  id: string
  baseRevision: number
  reportId: string
  employeeId: string
  basis: "self_declared" | "recorded"
  status: "excluded" | "lifted"
  reason: string
}>

/**
 * 通報ごとに担当者を外す記録の版。外す（`excluded`）か、外したことを取り消す（`lifted`）かだけで、取り消した記録は
 * 終わり。通報、従業員、根拠は最初の版から変えない。
 *
 * - 本人の申し出（`self_declared`）は、外す従業員が記録する担当者自身であるときだけ。取り消せない。外された本人が
 *   関係を申し出たことを、ほかの担当者の判断で覆さないため。
 * - ほかの担当者の記録（`recorded`）は、指定を持つ別の従業員を外す。取り消せるのは外された本人でない担当者だけ。
 *   外された本人はそもそもその通報に触れられないが、ここでも拒否する。
 */
export class WhistleblowingExclusionEntity {
  readonly id
  readonly baseRevision
  readonly reportId
  readonly employeeId
  readonly basis
  readonly status
  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.reportId = props.reportId
    this.employeeId = props.employeeId
    this.basis = props.basis
    this.status = props.status
    this.reason = props.reason
    Object.freeze(this)
  }

  /** 確かめ終えた内容をそのまま持つ版。保存した版を読み戻すときにも使う。 */
  static from(command: WhistleblowingExclusionValue): WhistleblowingExclusionEntity {
    return new WhistleblowingExclusionEntity({
      id: command.id,
      baseRevision: command.expected_revision,
      reportId: command.report_id,
      employeeId: command.employee_id,
      basis: command.basis,
      status: command.status,
      reason: command.reason,
    })
  }

  /** 担当者を通報から外す。 */
  static open(
    command: WhistleblowingExclusionValue,
    context: Recorder & OpeningFacts,
  ): WhistleblowingExclusionEntity | ApplicationError {
    if (!context.decidedByHuman) {
      return new ForbiddenError("whistleblowing_human_handler_required")
    }

    if (command.expected_revision !== 0 || command.status !== "excluded") {
      return new ConflictError("whistleblowing_exclusion_transition_invalid")
    }

    const self = command.employee_id === context.actorEmployeeId

    if ((command.basis === "self_declared") !== self) {
      return new ConflictError("whistleblowing_exclusion_basis_mismatch")
    }

    if (!self && !context.targetDesignated) {
      return new ConflictError("whistleblowing_exclusion_target_not_handler")
    }

    if (context.openExists) {
      return new ConflictError("whistleblowing_exclusion_exists")
    }

    return WhistleblowingExclusionEntity.from(command)
  }

  /** 外したことを取り消す。 */
  change(
    command: WhistleblowingExclusionValue,
    context: Recorder,
  ): WhistleblowingExclusionEntity | ApplicationError {
    if (!context.decidedByHuman) {
      return new ForbiddenError("whistleblowing_human_handler_required")
    }

    if (
      command.report_id !== this.reportId ||
      command.employee_id !== this.employeeId ||
      command.basis !== this.basis
    ) {
      return new ConflictError("whistleblowing_exclusion_content_fixed")
    }

    if (this.status !== "excluded" || command.status !== "lifted") {
      return new ConflictError("whistleblowing_exclusion_transition_invalid")
    }

    if (this.basis === "self_declared") {
      return new ConflictError("whistleblowing_exclusion_self_declared_permanent")
    }

    if (command.employee_id === context.actorEmployeeId) {
      return new ForbiddenError("whistleblowing_exclusion_self_lift")
    }

    return WhistleblowingExclusionEntity.from(command)
  }

  /** この版の番号。 */
  get revision() {
    return this.baseRevision + 1
  }

  /** 同じ内容の要求か。冪等キーの再送を見分けるために使う。 */
  isSameAs(command: WhistleblowingExclusionValue) {
    return sameJson(this, WhistleblowingExclusionEntity.from(command))
  }
}

import { ConflictError, ForbiddenError, type ApplicationError } from "@open-base/core/lib/errors"
import {
  WhistleblowingExclusionValue,
  type WhistleblowingExclusion,
} from "@open-base/core/compliance/whistleblowing/domain/values/whistleblowing-exclusion.value"

/** 合成側とリポジトリが確かめて渡す事実。 */
export type WhistleblowingExclusionContext = Readonly<{
  /** 記録する担当者の従業員。 */
  actorEmployeeId: string
  decidedByHuman: boolean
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

  static change(
    current: WhistleblowingExclusion | null,
    input: WhistleblowingExclusion,
    context: WhistleblowingExclusionContext,
  ): WhistleblowingExclusionEntity | ApplicationError {
    const next = new WhistleblowingExclusionValue(input)

    if (!context.decidedByHuman) {
      return new ForbiddenError("whistleblowing_human_handler_required")
    }

    const self = next.employee_id === context.actorEmployeeId

    if (current === null) {
      if (next.expected_revision !== 0 || next.status !== "excluded") {
        return new ConflictError("whistleblowing_exclusion_transition_invalid")
      }

      if ((next.basis === "self_declared") !== self) {
        return new ConflictError("whistleblowing_exclusion_basis_mismatch")
      }

      if (!self && !context.targetDesignated) {
        return new ConflictError("whistleblowing_exclusion_target_not_handler")
      }

      if (context.openExists) {
        return new ConflictError("whistleblowing_exclusion_exists")
      }

      return new WhistleblowingExclusionEntity({
        id: next.id,
        baseRevision: next.expected_revision,
        reportId: next.report_id,
        employeeId: next.employee_id,
        basis: next.basis,
        status: next.status,
        reason: next.reason,
      })
    }

    if (
      next.report_id !== current.report_id ||
      next.employee_id !== current.employee_id ||
      next.basis !== current.basis
    ) {
      return new ConflictError("whistleblowing_exclusion_content_fixed")
    }

    if (current.status !== "excluded" || next.status !== "lifted") {
      return new ConflictError("whistleblowing_exclusion_transition_invalid")
    }

    if (current.basis === "self_declared") {
      return new ConflictError("whistleblowing_exclusion_self_declared_permanent")
    }

    if (self) {
      return new ForbiddenError("whistleblowing_exclusion_self_lift")
    }

    return new WhistleblowingExclusionEntity({
      id: next.id,
      baseRevision: next.expected_revision,
      reportId: next.report_id,
      employeeId: next.employee_id,
      basis: next.basis,
      status: next.status,
      reason: next.reason,
    })
  }
}

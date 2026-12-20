import {
  whistleblowingExclusionSchema,
  type WhistleblowingExclusion,
} from "@open-base/core/compliance/whistleblowing/domain/whistleblowing-command"

export type WhistleblowingExclusionFailure =
  | "whistleblowing_human_handler_required"
  | "whistleblowing_exclusion_exists"
  | "whistleblowing_exclusion_basis_mismatch"
  | "whistleblowing_exclusion_target_not_handler"
  | "whistleblowing_exclusion_transition_invalid"
  | "whistleblowing_exclusion_content_fixed"
  | "whistleblowing_exclusion_self_declared_permanent"
  | "whistleblowing_exclusion_self_lift"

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
  private constructor(readonly snapshot: Readonly<WhistleblowingExclusion>) {
    Object.freeze(this)
  }

  static change(
    current: WhistleblowingExclusion | null,
    input: WhistleblowingExclusion,
    context: WhistleblowingExclusionContext,
  ): WhistleblowingExclusionEntity | WhistleblowingExclusionFailure {
    const next = Object.freeze(whistleblowingExclusionSchema.parse(input))
    if (!context.decidedByHuman) return "whistleblowing_human_handler_required"
    const self = next.employee_id === context.actorEmployeeId
    if (current === null) {
      if (next.expected_revision !== 0 || next.status !== "excluded")
        return "whistleblowing_exclusion_transition_invalid"
      if ((next.basis === "self_declared") !== self)
        return "whistleblowing_exclusion_basis_mismatch"
      if (!self && !context.targetDesignated) return "whistleblowing_exclusion_target_not_handler"
      if (context.openExists) return "whistleblowing_exclusion_exists"
      return new WhistleblowingExclusionEntity(next)
    }
    if (
      next.report_id !== current.report_id ||
      next.employee_id !== current.employee_id ||
      next.basis !== current.basis
    )
      return "whistleblowing_exclusion_content_fixed"
    if (current.status !== "excluded" || next.status !== "lifted")
      return "whistleblowing_exclusion_transition_invalid"
    if (current.basis === "self_declared") return "whistleblowing_exclusion_self_declared_permanent"
    if (self) return "whistleblowing_exclusion_self_lift"
    return new WhistleblowingExclusionEntity(next)
  }
}

import type { z } from "zod"

type Mode = Readonly<{
  approval_mode: "any" | "all" | "minimum"
  minimum_approvals?: number | undefined
}>
type Candidates = Mode &
  Readonly<{
    governance_authority?: unknown
    approvers: readonly unknown[]
    escalation_approvers: readonly unknown[]
  }>

type Props = Readonly<{
  mode: Mode["approval_mode"]
  minimum: number | null
}>

/** 一つの段の承認に必要な人数。期限を過ぎてから参加できる人を当てにして段を開かない。 */
export class CompanyProcedureQuorumValue {
  readonly mode
  readonly minimum

  constructor(props: Props) {
    this.mode = props.mode
    this.minimum = props.minimum
    Object.freeze(this)
  }

  /** 保存済みの値は未指定を null、設定時の入力は undefined として受け取る。 */
  static needsMinimum(mode: Props["mode"], minimum: number | null | undefined): boolean {
    return mode === "minimum" && (minimum === undefined || minimum === null)
  }

  /** 人数指定の有無を確かめる。承認候補を別途必須にしている入口でも使う。 */
  static checkMinimum(this: void, step: Mode, ctx: Pick<z.RefinementCtx, "addIssue">): void {
    if (CompanyProcedureQuorumValue.needsMinimum(step.approval_mode, step.minimum_approvals)) {
      ctx.addIssue({
        code: "custom",
        path: ["minimum_approvals"],
        message: "minimum_approvals is required for minimum mode",
      })
    }
  }

  /** 権限が候補と定足数を定める段に、個別の候補や必要人数は指定できない。 */
  static checkCandidates(
    this: void,
    step: Candidates,
    ctx: Pick<z.RefinementCtx, "addIssue">,
  ): void {
    if (step.governance_authority !== undefined) {
      if (
        step.approvers.length !== 0 ||
        step.escalation_approvers.length !== 0 ||
        step.approval_mode !== "any" ||
        step.minimum_approvals !== undefined
      ) {
        ctx.addIssue({
          code: "custom",
          path: ["governance_authority"],
          message: "governance authority defines its own candidates and quorum",
        })
      }
    } else if (step.approvers.length === 0) {
      ctx.addIssue({ code: "custom", path: ["approvers"], message: "approvers are required" })
    }

    CompanyProcedureQuorumValue.checkMinimum(step, ctx)
  }

  /** 通常候補だけで成立しないときは null。候補の資格と重複は数える前に確認する。 */
  requiredFor(candidateCount: number): number | null {
    if (!Number.isSafeInteger(candidateCount) || candidateCount < 1) {
      return null
    }

    if (this.mode === "all") {
      return candidateCount
    }

    if (this.mode === "any") {
      return 1
    }

    return this.mode === "minimum" &&
      this.minimum !== null &&
      Number.isSafeInteger(this.minimum) &&
      this.minimum > 0 &&
      this.minimum <= candidateCount
      ? this.minimum
      : null
  }
}

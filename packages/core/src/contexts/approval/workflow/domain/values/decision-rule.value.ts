type Props = Readonly<{
  candidateCount: number
  requiredApprovals: number
  requiredParticipants: number
  negativeDecisionRule: "any-reject" | "approval-impossible"
}>

/** 一つの段階の決議条件。資格・代理・重複の確認を終えた本人一人につき一票を集計する。 */
export class DecisionRuleValue {
  readonly candidateCount
  readonly requiredApprovals
  readonly requiredParticipants
  readonly negativeDecisionRule

  constructor(props: Props) {
    this.candidateCount = props.candidateCount
    this.requiredApprovals = props.requiredApprovals
    this.requiredParticipants = props.requiredParticipants
    this.negativeDecisionRule = props.negativeDecisionRule
    Object.freeze(this)
  }

  /** 差し戻し、却下、承認の順に判定し、まだ決まらなければ null を返す。 */
  outcomeOf(
    attestations: ReadonlyArray<Readonly<{ action: "approve" | "reject" | "return" }>>,
  ): "approved" | "rejected" | "returned" | null {
    if (attestations.some((attestation) => attestation.action === "return")) {
      return "returned"
    }

    const approvals = attestations.filter((attestation) => attestation.action === "approve").length
    const rejections = attestations.length - approvals

    if (
      rejections > 0 &&
      (this.negativeDecisionRule === "any-reject" ||
        rejections > this.candidateCount - this.requiredApprovals)
    ) {
      return "rejected"
    }

    return approvals >= this.requiredApprovals && attestations.length >= this.requiredParticipants
      ? "approved"
      : null
  }
}

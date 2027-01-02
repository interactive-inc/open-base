import { ApplicationStateValue } from "@open-base/core/company/procedure/domain/values/application-state.value"
import type { SystemAttestationView } from "@open-base/core/approval/workflow/domain/values/system-attestation-view.value"
import type { SystemProposalView } from "@open-base/core/approval/workflow/domain/values/system-proposal-view.value"

type Props = Readonly<{
  /** 申請の今の版。 */
  proposal: SystemProposalView
  /** 今の版に付いた判断。 */
  decisions: ReadonlyArray<SystemAttestationView>
}>

/** 会社の申請。案件の状態の移り方はSystemが決め、ここは申請として誰に何を許すかを答える。 */
export class ApplicationEntity {
  readonly proposal: Props["proposal"]
  readonly decisions: Props["decisions"]

  constructor(props: Props) {
    this.proposal = props.proposal
    this.decisions = props.decisions
    Object.freeze(this)
  }

  get status(): ApplicationStateValue["status"] {
    return ApplicationStateValue.statusOf(this.proposal.status)
  }

  /**
   * この人が、見た版と段階に同じ向きの判断を残しているか。応答が途切れた後の送り直しを見分ける。コメントの違いは見ない。
   * 承認の後の操作だけをやり直す人が、画面から承認を送り直すため。
   */
  hasDecision(
    props: Readonly<{
      accountId: string
      action: "approve" | "reject"
      decisionTarget: ApplicationStateValue["decisionTarget"]
    }>,
  ): boolean {
    return (
      this.proposal.version === props.decisionTarget.proposalVersion &&
      this.proposal.digest === props.decisionTarget.proposalDigest &&
      this.decisions.some(
        (decision) =>
          decision.actorAccountId === props.accountId &&
          decision.taskKey === props.decisionTarget.taskKey &&
          decision.round === props.decisionTarget.taskRound &&
          (decision.action === "approve") === (props.action === "approve"),
      )
    )
  }
}

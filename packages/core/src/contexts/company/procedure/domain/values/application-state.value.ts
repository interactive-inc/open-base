import type { SystemProposalView } from "@open-base/core/approval/workflow/domain/values/system-proposal-view.value"

type Status = "pending" | "approved" | "rejected" | "withdrawn"

/** 差し戻しは申請者が直せば続くので、判断待ちとして見せる。承認の後の操作が済んでも、申請としては承認のまま。 */
const statuses: Readonly<Record<SystemProposalView["status"], Status>> = {
  pending: "pending",
  returned: "pending",
  approved: "approved",
  executed: "approved",
  rejected: "rejected",
  cancelled: "withdrawn",
}

type Props = Readonly<{
  proposal: Pick<
    SystemProposalView,
    | "version"
    | "digest"
    | "status"
    | "currentTaskKey"
    | "currentTaskRound"
    | "lastTaskKey"
    | "lastTaskRound"
  >
}>

/** 申請者と判断する人に見せる、申請の今の状態。 */
export class ApplicationStateValue {
  readonly status: Status
  /** 判断を待つ段階。差し戻された申請では `returned:` に続けて、差し戻した段階を示す。 */
  readonly currentStep: string | null
  /** 読んだ版と段階。判断するときに送り返し、読んだ後に申請が進んでいれば断る。 */
  readonly decisionTarget: Readonly<{
    proposalVersion: number
    proposalDigest: string
    taskKey: string
    taskRound: number
  }>

  constructor(props: Props) {
    this.status = ApplicationStateValue.statusOf(props.proposal.status)

    this.currentStep =
      props.proposal.status === "returned"
        ? `returned:${props.proposal.lastTaskKey}`
        : props.proposal.currentTaskKey

    this.decisionTarget = Object.freeze({
      proposalVersion: props.proposal.version,
      proposalDigest: props.proposal.digest,
      taskKey: props.proposal.currentTaskKey ?? props.proposal.lastTaskKey,
      taskRound: props.proposal.currentTaskRound ?? props.proposal.lastTaskRound,
    })

    Object.freeze(this)
  }

  static statusOf(status: SystemProposalView["status"]): Status {
    return statuses[status]
  }

  /** この状態に見える申請を探すときの、Systemの案件の状態。 */
  static systemStatusesOf(status: Status): ReadonlyArray<SystemProposalView["status"]> {
    return (Object.keys(statuses) as SystemProposalView["status"][]).filter(
      (systemStatus) => statuses[systemStatus] === status,
    )
  }
}

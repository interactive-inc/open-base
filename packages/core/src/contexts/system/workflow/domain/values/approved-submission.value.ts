import type { SystemProposalView } from "@open-base/core/system/workflow/domain/values/system-proposal-view.value"

type Decision = {
  taskKey: string
  round: number
  action: string
  actorAccountId: string
  representedAccountId: string
}

type Props = Readonly<{ number: number; body: string }>

/** 提出者以外の最終判断と、提出済みの本文に結びついた承認。 */
export class ApprovedSubmission {
  readonly number: number
  private readonly body: string
  private constructor(props: Props) {
    this.number = props.number
    this.body = props.body
    Object.freeze(this)
  }
  static verify(input: {
    proposal: SystemProposalView
    decisions: readonly Decision[]
    procedure: string
    author: string
    submittedAt: string
  }) {
    if (
      !input.procedure ||
      input.proposal.status !== "approved" ||
      input.proposal.lastTaskOutcome !== "approved" ||
      input.proposal.createdByAccountId !== input.author ||
      !(input.proposal.createdAt.getTime() >= Date.parse(input.submittedAt)) ||
      input.procedure !== `${input.proposal.procedureKey}@${input.proposal.procedureRevision}` ||
      !input.decisions.some(
        (d) =>
          d.taskKey === input.proposal.lastTaskKey &&
          d.round === input.proposal.lastTaskRound &&
          d.action === "approve" &&
          d.actorAccountId !== input.author &&
          d.representedAccountId !== input.author,
      )
    ) {
      return null
    }

    return new ApprovedSubmission({ number: input.proposal.number, body: input.proposal.bodyJson })
  }
  matches(number: number | undefined, payload: Readonly<Record<string, string | number>>) {
    if (this.number !== number) {
      return false
    }

    const body: unknown = JSON.parse(this.body)

    return (
      body !== null &&
      typeof body === "object" &&
      !Array.isArray(body) &&
      Object.keys(body).length === Object.keys(payload).length &&
      Object.entries(payload).every(
        (entry) => Object.hasOwn(body, entry[0]) && Reflect.get(body, entry[0]) === entry[1],
      )
    )
  }
}

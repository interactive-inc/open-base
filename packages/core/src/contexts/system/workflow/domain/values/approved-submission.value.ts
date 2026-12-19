import type { SystemProposalView } from "@open-base/core/system/workflow/domain/definitions/workflow/system-proposal-view.definition"

type Decision = {
  taskKey: string
  round: number
  action: string
  actorAccountId: string
  representedAccountId: string
}

/** 提出者以外の最終判断と、提出済みの本文に結びついた承認。 */
export class ApprovedSubmission {
  private constructor(
    readonly number: number,
    private readonly body: string,
  ) {}
  static verify(input: {
    proposal: SystemProposalView
    decisions: readonly Decision[]
    procedure: string
    author: string
    submittedAt: string
  }) {
    const { proposal, decisions, author, submittedAt, procedure } = input
    if (
      !procedure ||
      proposal.status !== "approved" ||
      proposal.lastTaskOutcome !== "approved" ||
      proposal.createdByAccountId !== author ||
      !(proposal.createdAt.getTime() >= Date.parse(submittedAt)) ||
      procedure !== `${proposal.procedureKey}@${proposal.procedureRevision}` ||
      !decisions.some(
        (d) =>
          d.taskKey === proposal.lastTaskKey &&
          d.round === proposal.lastTaskRound &&
          d.action === "approve" &&
          d.actorAccountId !== author &&
          d.representedAccountId !== author,
      )
    )
      return null
    return new ApprovedSubmission(proposal.number, proposal.bodyJson)
  }
  matches(number: number | undefined, payload: Readonly<Record<string, string | number>>) {
    if (this.number !== number) return false
    const body: unknown = JSON.parse(this.body)
    return (
      body !== null &&
      typeof body === "object" &&
      !Array.isArray(body) &&
      Object.keys(body).length === Object.keys(payload).length &&
      Object.entries(payload).every(
        ([key, value]) => Object.hasOwn(body, key) && Reflect.get(body, key) === value,
      )
    )
  }
}

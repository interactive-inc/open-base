import { ApplicationError, ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import type { SubmissionEvidence } from "@open-base/core/approval/workflow/domain/values/submission-evidence.value"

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

  /**
   * 手続き（`<key>@<revision>`）、申請した人、業務の版を記録した時刻より後の申請、申請した人とも代理とも異なる人の
   * 最終の承認を確かめる。手続きが無ければ `approval_unavailable`、承認として使えなければ `approval_invalid` を返す。
   */
  static verify(
    props: Readonly<{
      submission: SubmissionEvidence | ApplicationError | null
      procedure: string | undefined
      author: string
      submittedAt: string
    }>,
  ): ApprovedSubmission | ApplicationError {
    if (!props.procedure) {
      return new UnavailableError("approval_unavailable")
    }

    if (props.submission instanceof ApplicationError) {
      return props.submission
    }

    if (props.submission === null) {
      return new ConflictError("approval_invalid")
    }

    const proposal = props.submission.proposal

    if (
      proposal.status !== "approved" ||
      proposal.lastTaskOutcome !== "approved" ||
      proposal.createdByAccountId !== props.author ||
      !(proposal.createdAt.getTime() >= Date.parse(props.submittedAt)) ||
      props.procedure !== `${proposal.procedureKey}@${proposal.procedureRevision}` ||
      !props.submission.decisions.some(
        (decision) =>
          decision.taskKey === proposal.lastTaskKey &&
          decision.round === proposal.lastTaskRound &&
          decision.action === "approve" &&
          decision.actorAccountId !== props.author &&
          decision.representedAccountId !== props.author,
      )
    ) {
      return new ConflictError("approval_invalid")
    }

    return new ApprovedSubmission({ number: proposal.number, body: proposal.bodyJson })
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

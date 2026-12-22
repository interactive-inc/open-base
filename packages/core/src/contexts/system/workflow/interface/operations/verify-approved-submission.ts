import { ApplicationError, ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import { ReadSystemApprovalEvidence } from "@open-base/core/system/workflow/interface/operations/read-system-approval-evidence"

type Props = Readonly<{
  procedure: string | undefined
  number: number
  author: string
  submittedAt: string
  accountId: string
  at: Date
}>

/**
 * 業務の版を確定する前に、申請番号の承認を確かめる。手続き（`<key>@<revision>`）、申請した人、
 * 業務の版を記録した時刻より後の申請、申請した人とも代理とも異なる人の最終の承認を求める。
 * 承認と、案件の状態が版の追記まで変わらないことを確かめる文を返す。手続きが無いか、Systemの
 * 正本を読めなければ `approval_unavailable`、承認として使えなければ `approval_invalid` を返す。
 */
export class VerifyApprovedSubmission {
  constructor(protected readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props) {
    const procedure = props.procedure

    if (!procedure) {
      return new UnavailableError("approval_unavailable")
    }

    const evidence = await new ReadSystemApprovalEvidence(this.c).execute(props)

    if (evidence instanceof ApplicationError) {
      return evidence
    }

    const approval = ApprovedSubmission.verify({
      proposal: evidence.proposal,
      decisions: evidence.decisions,
      author: props.author,
      submittedAt: props.submittedAt,
      procedure,
    })

    if (!approval) {
      return new ConflictError("approval_invalid")
    }

    return { approval, guard: evidence.guard }
  }
}

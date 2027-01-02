import { ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { SubmissionEvidence } from "@open-base/core/approval/workflow/domain/values/submission-evidence.value"
import { SystemProposals } from "@open-base/core/approval/workflow/interface/queries/system-proposals"

type Props = Readonly<{ number: number }>

/**
 * 申請番号の申請と判断を読む。承認として使えるかは、読んだ人ではなくユースケースが `ApprovedSubmission` で確かめる。
 * 申請が無ければ `approval_invalid`、Systemの正本を読めなければ `approval_unavailable` を返す。
 */
export class ReadSystemApprovalEvidence {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<SubmissionEvidence | ConflictError | UnavailableError> {
    const query = new SystemProposals(this.c).withVisibility({
      visibleCompletionOperationKeys: [null],
    })

    const proposal = await query.findByNumber(props.number)

    if (proposal instanceof Error) {
      return new UnavailableError("approval_unavailable", undefined, { cause: proposal })
    }

    if (!proposal) {
      return new ConflictError("approval_invalid")
    }

    const decisions = await query.listAttestations(proposal.caseId)

    if (decisions instanceof Error) {
      return new UnavailableError("approval_unavailable", undefined, { cause: decisions })
    }

    return { proposal, decisions }
  }
}

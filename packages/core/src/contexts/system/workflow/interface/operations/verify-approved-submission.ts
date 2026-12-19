import { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import { readSystemApprovalEvidence } from "@open-base/core/system/workflow/interface/operations/read-system-approval-evidence"

/**
 * 業務の版を確定する前に、申請番号の承認を確かめる。手続き（`<key>@<revision>`）、申請した人、
 * 業務の版を記録した時刻より後の申請、申請した人とも代理とも異なる人の最終の承認を求める。
 * 承認と、案件の状態が版の追記まで変わらないことを確かめる文を返す。手続きが無いか、Systemの
 * 正本を読めなければ `approval_unavailable`、承認として使えなければ `approval_invalid` を返す。
 */
export async function verifyApprovedSubmission(
  context: Readonly<{ env: { DB: D1Database } }>,
  input: Readonly<{
    procedure: string | undefined
    number: number
    author: string
    submittedAt: string
    accountId: string
    at: Date
  }>,
) {
  const { procedure } = input
  if (!procedure) return "approval_unavailable" as const
  const evidence = await readSystemApprovalEvidence(context, input)
  if (typeof evidence === "string") return evidence
  const approval = ApprovedSubmission.verify({
    proposal: evidence.proposal,
    decisions: evidence.decisions,
    author: input.author,
    submittedAt: input.submittedAt,
    procedure,
  })
  if (!approval) return "approval_invalid" as const
  return { approval, guard: evidence.guard }
}

import { openSystemProposals } from "@open-base/core/system/workflow/interface/operations/open-system-proposals"
import { prepareSystemCaseReadGuard } from "@open-base/core/system/workflow/interface/operations/prepare-system-case-read-guard"

/**
 * 申請番号の申請と判断を読み、読んだ案件の状態が業務の版の追記まで変わらないことを確かめる文を返す。
 * 読む人が案件を読めることは開示の文が確かめる。読めない、無い、読む間に別の案件に変わった申請は
 * `approval_invalid`、Systemの正本を読めなければ `approval_unavailable` を返す。
 */
export async function readSystemApprovalEvidence(
  context: Readonly<{ env: { DB: D1Database } }>,
  input: Readonly<{ number: number; accountId: string; at: Date }>,
) {
  const { env } = context
  const query = openSystemProposals({ env, visibleCompletionOperationKeys: [null] })
  const initial = await query.findByNumber(input.number)
  if (initial instanceof Error) return "approval_unavailable" as const
  if (!initial) return "approval_invalid" as const
  const guard = await prepareSystemCaseReadGuard(
    { env },
    { caseId: initial.caseId, accountId: input.accountId, at: input.at },
  )
  if (guard instanceof Error) return "approval_unavailable" as const
  const proposal = await query.findByNumber(input.number)
  if (proposal instanceof Error) return "approval_unavailable" as const
  if (!proposal || proposal.caseId !== initial.caseId || proposal.number !== input.number)
    return "approval_invalid" as const
  const decisions = await query.listAttestations(proposal.caseId)
  if (decisions instanceof Error) return "approval_unavailable" as const
  return { proposal, decisions, guard: guard(input.at) }
}

import { ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { OpenSystemProposals } from "@open-base/core/system/workflow/interface/operations/open-system-proposals"
import { RequireSystemCaseAccess } from "@open-base/core/system/workflow/interface/queries/require-system-case-access"

type Props = Readonly<{ number: number; accountId: string; at: Date }>

/**
 * 申請番号の申請と判断を読み、読んだ案件の状態が業務の版の追記まで変わらないことを確かめる文を返す。
 * 読む人が案件を読めることは開示の文が確かめる。読めない、無い、読む間に別の案件に変わった申請は
 * `approval_invalid`、Systemの正本を読めなければ `approval_unavailable` を返す。
 */
export class ReadSystemApprovalEvidence {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props) {
    const query = new OpenSystemProposals(this.c).withVisibility({
      visibleCompletionOperationKeys: [null],
    })

    const initial = await query.findByNumber(props.number)

    if (initial instanceof Error) {
      return new UnavailableError("approval_unavailable", undefined, { cause: initial })
    }

    if (!initial) {
      return new ConflictError("approval_invalid")
    }

    const guard = await new RequireSystemCaseAccess(this.c).prepare({
      caseId: initial.caseId,
      accountId: props.accountId,
      at: props.at,
    })

    if (guard instanceof Error) {
      return new UnavailableError("approval_unavailable", undefined, { cause: guard })
    }

    const proposal = await query.findByNumber(props.number)

    if (proposal instanceof Error) {
      return new UnavailableError("approval_unavailable", undefined, { cause: proposal })
    }

    if (!proposal || proposal.caseId !== initial.caseId || proposal.number !== props.number) {
      return new ConflictError("approval_invalid")
    }

    const decisions = await query.listAttestations(proposal.caseId)

    if (decisions instanceof Error) {
      return new UnavailableError("approval_unavailable", undefined, { cause: decisions })
    }

    return { proposal, decisions, guard: guard(props.at) }
  }
}

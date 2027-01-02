import type { SystemProposalView } from "@open-base/core/approval/workflow/domain/values/system-proposal-view.value"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { UnavailableError } from "@open-base/core/lib/errors"
import { sameJson } from "@open-base/core/lib/utils"
import { ListSystemPermissionHolderAccounts } from "@open-base/core/access/authorization/interface/queries/list-system-permission-holder-accounts"
import { PendingDecisionSql } from "@open-base/core/approval/workflow/interface/queries/pending-decision-sql"
import { SystemProposals } from "@open-base/core/approval/workflow/interface/queries/system-proposals"
import { sql, type SQL } from "drizzle-orm"

type Props = Readonly<{
  /** 申請番号。 */
  number: number
  version?: number
  /** 手続き（`<key>@<revision>`）。設定していない業務には、当てはまる申請が無い。 */
  procedure: string | undefined
  /** 業務の版から作った、申請の本文。 */
  payload: Readonly<Record<string, string | number>>
  /** 本文を申請してよい人が版から決まるなら、その人。決まらなければ null。 */
  author: string | null
  /** 版の作成者以外にも申請を認めるとき、申請した人に求める権限。 */
  authorPermissions?: readonly string[]
}>

/**
 * 操作する人が、業務の版を本文にした申請を判断する人かを確かめる。判断する人は、今の段階の候補、候補から委任を受けた人、
 * もう判断した人で、申請した人と、申請の一覧を見られるだけの人は含まない。取り下げた申請には、判断する人はいない。
 *
 * 判断する人なら、見せる時にも同じことを確かめる文を返し、違えば null を返す。要約だけを申請の本文に載せる業務が、その版の
 * 残り（証憑など）を判断する人に見せるときに使う。
 */
export class AuthorizeSubmissionDecider {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<D1PreparedStatement | null | UnavailableError> {
    const proposal = await new SystemProposals(this.c)
      .withVisibility({ visibleCompletionOperationKeys: [null] })
      .findByNumber(props.number)

    if (proposal instanceof Error) {
      return new UnavailableError("approval_unavailable", undefined, { cause: proposal })
    }

    if (
      proposal === null ||
      (props.version !== undefined && props.version !== proposal.version) ||
      props.procedure !== `${proposal.procedureKey}@${proposal.procedureRevision}` ||
      (props.author !== null && props.author !== proposal.createdByAccountId) ||
      !sameJson(JSON.parse(proposal.bodyJson), props.payload)
    ) {
      return null
    }

    const holders = new ListSystemPermissionHolderAccounts(this.c)

    const authorized = (props.authorPermissions ?? []).map(
      (permissionKey) =>
        sql` AND ${proposal.createdByAccountId} IN (${holders.select({ permissionKey, resource: null }, this.c.var.revisions.access.now)})`,
    )

    const condition = sql`${this.decides(proposal)}${sql.join(authorized)}`

    return (await checkCondition(this.c.env.DB, condition))
      ? batchGuard(this.c.env.DB, condition)
      : null
  }

  private decides(proposal: SystemProposalView): SQL {
    const accountId = this.c.var.revisions.access.accountId
    const at = this.c.var.revisions.access.now

    return sql`EXISTS (
      SELECT 1 FROM system_cases AS workflow_case
      WHERE workflow_case.id = ${proposal.caseId}
        AND NOT EXISTS (
          SELECT 1 FROM system_proposals AS newer
          WHERE newer.series_id = ${proposal.seriesId} AND newer.version > ${proposal.version}
        )
        AND workflow_case.status <> 'cancelled'
        AND (
          EXISTS (
            SELECT 1 FROM system_human_attestations AS attestation
            WHERE attestation.case_id = workflow_case.id
              AND ${accountId} IN (attestation.actor_account_id, attestation.represented_account_id)
          )
          OR ${new PendingDecisionSql().execute({ actorAccountId: accountId, at, expectedTask: null })}
        )
    )`
  }
}

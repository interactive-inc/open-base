import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { UnavailableError } from "@open-base/core/lib/errors"
import { CanonicalSystemJsonValue } from "@open-base/core/system/workflow/domain/values/canonical-system-json.value"
import { EffectiveDelegationSql } from "@open-base/core/system/workflow/interface/queries/effective-delegation-sql"
import { SystemProposals } from "@open-base/core/system/workflow/interface/queries/system-proposals"
import { sql, type SQL } from "drizzle-orm"

type Props = Readonly<{
  /** 申請番号。 */
  number: number
  /** 手続き（`<key>@<revision>`）。設定していない業務には、当てはまる申請が無い。 */
  procedure: string | undefined
  /** 業務の版から作った、申請の本文。 */
  payload: Readonly<Record<string, string | number>>
  /** 本文を申請してよい人が版から決まるなら、その人。決まらなければ null。 */
  author: string | null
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
      props.procedure !== `${proposal.procedureKey}@${proposal.procedureRevision}` ||
      (props.author !== null && props.author !== proposal.createdByAccountId) ||
      !this.isSameBody(proposal.bodyJson, props.payload)
    ) {
      return null
    }

    const condition = this.decides(proposal.caseId)

    return (await checkCondition(this.c.env.DB, condition))
      ? batchGuard(this.c.env.DB, condition)
      : null
  }

  private isSameBody(bodyJson: string, payload: Props["payload"]): boolean {
    const body = CanonicalSystemJsonValue.create(JSON.parse(bodyJson))
    const expected = CanonicalSystemJsonValue.create(payload)

    return !(body instanceof Error) && !(expected instanceof Error) && body.equals(expected)
  }

  private decides(caseId: string): SQL {
    const accountId = this.c.var.revisions.access.accountId
    const at = this.c.var.revisions.access.now

    return sql`EXISTS (
      SELECT 1 FROM system_cases AS workflow_case
      WHERE workflow_case.id = ${caseId}
        AND workflow_case.status <> 'cancelled'
        AND (
          EXISTS (
            SELECT 1 FROM system_human_attestations AS attestation
            WHERE attestation.case_id = workflow_case.id
              AND ${accountId} IN (attestation.actor_account_id, attestation.represented_account_id)
          )
          OR EXISTS (
            SELECT 1 FROM system_decision_tasks AS task
            JOIN system_decision_task_candidates AS candidate
              ON candidate.case_id = task.case_id
             AND candidate.task_key = task.task_key
             AND candidate.round = task.round
            WHERE task.case_id = workflow_case.id
              AND task.outcome IS NULL
              AND (candidate.eligible_from IS NULL OR candidate.eligible_from <= ${at.getTime()})
              AND (
                candidate.candidate_account_id = ${accountId}
                OR (task.delegation_policy = 'allowed' AND EXISTS (
                  SELECT 1 FROM system_delegations AS delegation
                  WHERE delegation.delegator_account_id = candidate.candidate_account_id
                    AND delegation.delegate_account_id = ${accountId}
                    AND ${new EffectiveDelegationSql().execute({ at })}
                    AND NOT EXISTS (
                      SELECT 1 FROM system_decision_task_exclusions AS exclusion
                      WHERE exclusion.case_id = task.case_id
                        AND exclusion.task_key = task.task_key
                        AND exclusion.round = task.round
                        AND exclusion.excluded_account_id = ${accountId}
                    )
                ))
              )
          )
        )
    )`
  }
}

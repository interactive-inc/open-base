import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { abortWhenPreviousStatementChangedNoRows } from "@open-base/core/lib/database/abort-when-previous-statement-changed-no-rows"
import type { AccountId } from "@open-base/core/system/identity/domain/schemas/iam/account-id.schema"
import type { SystemD1Context } from "@open-base/core/lib/database/execution-context"

type Context = SystemD1Context

/** 上位contextの更新と同じD1 batchへ組み込める、所有者限定のSystem Case取消文を作る。 */
export class PrepareSystemProcedureCancellationAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  prepareSystemProcedureCancellation(
    input: Readonly<{ number: number; createdByAccountId: AccountId; cancelledAt: Date }>,
  ): ReadonlyArray<D1PreparedStatement> | Error {
    if (
      !Number.isSafeInteger(input.number) ||
      input.number <= 0 ||
      !Number.isSafeInteger(input.cancelledAt.getTime())
    ) {
      return new Error("invalid System procedure cancellation")
    }

    const currentCase = sql`SELECT workflow_case.id
    FROM system_proposal_numbers AS number
    JOIN system_proposals AS proposal ON proposal.series_id = number.series_id
    JOIN system_proposal_cases AS link ON link.proposal_id = proposal.id
    JOIN system_cases AS workflow_case ON workflow_case.id = link.case_id
    WHERE number.number = ${input.number}
      AND proposal.created_by_account_id = ${input.createdByAccountId}
      AND proposal.version = (
        SELECT max(latest.version)
        FROM system_proposals AS latest
        WHERE latest.series_id = proposal.series_id
      )
      AND workflow_case.status = 'pending'
    LIMIT 1`
    const cancelledAt = input.cancelledAt.getTime()

    return [
      toD1Statement(
        this.c.env.DB,
        sql`UPDATE system_decision_tasks
       SET outcome = 'cancelled', closed_at = ${cancelledAt}
       WHERE case_id = (${currentCase}) AND outcome IS NULL`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`UPDATE system_cases
       SET status = 'cancelled', updated_at = ${cancelledAt}
       WHERE id = (${currentCase}) AND status = 'pending'`,
      ),
      abortWhenPreviousStatementChangedNoRows(this.c.env.DB),
    ]
  }
}

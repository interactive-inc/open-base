import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { consumeExecutionAuthorization } from "@open-base/core/system/workflow/domain/policies/consume-execution-authorization.policy"
import { abortWhenPreviousStatementChangedNoRows } from "@open-base/core/lib/database/abort-when-previous-statement-changed-no-rows"
import type { ExecutionAuthorizationSnapshot } from "@open-base/core/system/workflow/domain/policies/restore-execution-authorization-snapshot.policy"
import type { ProposalDigest } from "@open-base/core/system/workflow/domain/schemas/workflow/system-case-reference.schema"
import type { SystemD1Context } from "@open-base/core/lib/database/execution-context"

type Context = SystemD1Context

/** 承認済みCaseの一回限り実行許可と下位contextの変更を同じD1 batchへ閉じる。 */
export class SystemD1AuthorizedExecutionAdapter {
  constructor(private readonly c: Context) {}

  async execute(
    input: Readonly<{
      authorization: ExecutionAuthorizationSnapshot
      proposalDigest: ProposalDigest
      executedAt: Date
      operationStatements: ReadonlyArray<D1PreparedStatement>
      completionStatements?: ReadonlyArray<D1PreparedStatement>
    }>,
  ): Promise<true | Error> {
    const used = consumeExecutionAuthorization(
      input.authorization,
      input.proposalDigest,
      input.executedAt,
    )
    if (used instanceof Error) return used
    const database = this.c.env.DB

    try {
      await database.batch([
        toD1Statement(
          database,
          sql`INSERT INTO system_execution_authorizations
               (id, case_id, operation_key, proposal_digest, granted_to_account_id,
                granted_at, expires_at, used_at)
             SELECT ${used.id}, ${used.caseId}, ${used.operationKey}, ${used.proposalDigest}, ${used.grantedToAccountId}, ${used.grantedAt.getTime()}, ${used.expiresAt.getTime()}, NULL
             WHERE EXISTS (
               SELECT 1 FROM system_accounts WHERE id = ${used.grantedToAccountId} AND status = 'active'
             )`,
        ),
        abortWhenPreviousStatementChangedNoRows(database),
        ...input.operationStatements,
        toD1Statement(
          database,
          sql`UPDATE system_execution_authorizations
             SET used_at = ${used.usedAt?.getTime() ?? -1}
             WHERE id = ${used.id} AND used_at IS NULL
               AND proposal_digest = ${input.proposalDigest}
               AND granted_at <= ${used.usedAt?.getTime() ?? -1} AND expires_at > ${used.usedAt?.getTime() ?? -1}`,
        ),
        abortWhenPreviousStatementChangedNoRows(database),
        toD1Statement(
          database,
          sql`UPDATE system_cases
             SET status = 'executed', updated_at = ${input.executedAt.getTime()}
             WHERE id = ${used.caseId} AND status = 'approved' AND proposal_digest = ${input.proposalDigest}`,
        ),
        abortWhenPreviousStatementChangedNoRows(database),
        ...(input.completionStatements ?? []),
      ])
      return true
    } catch (cause) {
      return cause instanceof Error
        ? cause
        : new Error("failed to execute authorized System operation", { cause })
    }
  }
}

import type { ProposalDigestValue } from "@open-base/core/system/workflow/domain/values/proposal-digest.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { ExecutionAuthorizationEntity } from "@open-base/core/system/workflow/domain/entities/execution-authorization.entity"
import { abortWhenPreviousStatementChangedNoRows } from "@open-base/core/lib/database/abort-when-previous-statement-changed-no-rows"
import type { ExecutionGrantValue } from "@open-base/core/system/workflow/domain/values/execution-grant.value"

type Props = Readonly<{
  authorization: ExecutionGrantValue
  proposalDigest: ProposalDigestValue["value"]
  executedAt: Date
  operationStatements: ReadonlyArray<D1PreparedStatement>
  completionStatements?: ReadonlyArray<D1PreparedStatement>
}>

/** 承認済みCaseの一回限り実行許可と下位contextの変更を同じD1 batchへ閉じる。 */
export class ExecuteAuthorizedCase {
  constructor(private readonly c: Context) {}

  async execute(props: Props): Promise<true | Error> {
    const used = ExecutionAuthorizationEntity.create(props.authorization).use(
      props.proposalDigest,
      props.executedAt,
    )

    if (used instanceof Error) {
      return used
    }

    const database = this.c.env.DB

    try {
      await database.batch([
        toD1Statement(
          database,
          sql`INSERT INTO system_execution_authorizations
               (id, case_id, operation_key, proposal_digest, granted_to_account_id,
                granted_at, expires_at, used_at)
             SELECT ${used.grant.id}, ${used.grant.caseId}, ${used.grant.operationKey}, ${used.grant.proposalDigest}, ${used.grant.grantedToAccountId}, ${used.grant.grantedAt.getTime()}, ${used.grant.expiresAt.getTime()}, NULL
             WHERE EXISTS (
               SELECT 1 FROM system_accounts WHERE id = ${used.grant.grantedToAccountId} AND status = 'active'
             )`,
        ),
        abortWhenPreviousStatementChangedNoRows(database),
        ...props.operationStatements,
        toD1Statement(
          database,
          sql`UPDATE system_execution_authorizations
             SET used_at = ${used.usedAt?.getTime() ?? -1}
             WHERE id = ${used.grant.id} AND used_at IS NULL
               AND proposal_digest = ${props.proposalDigest}
               AND granted_at <= ${used.usedAt?.getTime() ?? -1} AND expires_at > ${used.usedAt?.getTime() ?? -1}`,
        ),
        abortWhenPreviousStatementChangedNoRows(database),
        toD1Statement(
          database,
          sql`UPDATE system_cases
             SET status = 'executed', updated_at = ${props.executedAt.getTime()}
             WHERE id = ${used.grant.caseId} AND status = 'approved' AND proposal_digest = ${props.proposalDigest}`,
        ),
        abortWhenPreviousStatementChangedNoRows(database),
        ...(props.completionStatements ?? []),
      ])

      return true
    } catch (cause) {
      return cause instanceof Error
        ? cause
        : new Error("failed to execute authorized System operation", { cause })
    }
  }
}

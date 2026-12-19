import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { AccountId } from "@open-base/core/system/identity/domain/schemas/iam/account-id.schema"
import type { SystemD1Context } from "@open-base/core/lib/database/execution-context"
import type { SystemStepUpGrantEntity } from "@open-base/core/system/identity/domain/entities/system-step-up-grant.entity"

type Context = SystemD1Context

/** 短命な再認証grantをhashだけで保存し、Accountと期限へfail closedに束縛する。 */
export class SystemStepUpGrantRepository {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async create(
    grant: SystemStepUpGrantEntity,
    auditStatements: ReadonlyArray<D1PreparedStatement>,
  ): Promise<"created" | Error> {
    const issuedAt = grant.issuedAt.getTime()
    try {
      const statements = [
        toD1Statement(
          this.c.env.DB,
          sql`UPDATE system_step_up_grants
           SET revoked_at = ${issuedAt}
           WHERE account_id = ${grant.accountId} AND revoked_at IS NULL
             AND issued_at <= ${issuedAt} AND expires_at > ${issuedAt}`,
        ),
        toD1Statement(
          this.c.env.DB,
          sql`INSERT INTO system_step_up_grants
             (id, account_id, token_hash, method, issued_at, expires_at, last_used_at, revoked_at)
           VALUES (${grant.id}, ${grant.accountId}, ${grant.tokenHash}, ${grant.method}, ${issuedAt}, ${grant.expiresAt.getTime()}, NULL, NULL)`,
        ),
        ...auditStatements,
      ]
      const results = await this.c.env.DB.batch(statements)
      if (results.length !== statements.length || results.some((result) => !result.success)) {
        return new Error("System step-up issuance batch did not succeed")
      }
      return "created"
    } catch (caught) {
      return caught instanceof Error ? caught : new Error("failed to issue System step-up grant")
    }
  }

  async use(accountId: AccountId, tokenHash: string, now: Date): Promise<boolean | Error> {
    const usedAt = now.getTime()
    try {
      const statements = [
        toD1Statement(
          this.c.env.DB,
          sql`UPDATE system_step_up_grants
           SET last_used_at = ${usedAt}
           WHERE account_id = ${accountId} AND token_hash = ${tokenHash}
             AND issued_at <= ${usedAt} AND expires_at > ${usedAt} AND revoked_at IS NULL
             AND (last_used_at IS NULL OR last_used_at <= ${usedAt})`,
        ),
        toD1Statement(this.c.env.DB, sql`SELECT changes() AS changed`),
      ]
      const results = await this.c.env.DB.batch<{ changed?: number }>(statements)
      if (results.length !== statements.length || results.some((result) => !result.success)) {
        return new Error("System step-up use batch did not succeed")
      }
      return results[1]?.results?.[0]?.changed === 1
    } catch (caught) {
      return caught instanceof Error ? caught : new Error("failed to use System step-up grant")
    }
  }
}

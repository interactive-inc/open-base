import { ConflictError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { and, eq, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import {
  organizationHeads as heads,
  organizationRegistrationReceipts as receipts,
  organizationRevisions as organizations,
} from "@open-base/core/database/schema/external/organization/organizations"
import { OrganizationRegistrationEntity } from "@open-base/core/external/organization/domain/entities/organization-registration.entity"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { isLatestCatalogRevision } from "@open-base/core/lib/d1/is-latest-catalog-revision"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

/** 組織の登録の受付。受付は書き換えず、消さない。 */
export class OrganizationRegistrationRepository {
  constructor(private readonly c: Context) {}

  /** 同じ人の同じ冪等キーで受け付けた登録。 */
  async find(key: string) {
    const statement = toD1Statement(
      this.c.env.DB,
      new QueryBuilder()
        .select({
          idempotency_key: receipts.idempotencyKey,
          request_digest: receipts.requestDigest,
          organization_id: receipts.organizationId,
          revision: receipts.revision,
          outcome: receipts.outcome,
        })
        .from(receipts)
        .where(
          and(
            eq(receipts.actorAccountId, this.c.var.revisions.access.accountId),
            eq(receipts.idempotencyKey, key),
          ),
        ),
    )

    const result = (
      await this.c.env.DB.batch<{
        idempotency_key: string
        request_digest: string
        organization_id: string
        revision: number
        outcome: OrganizationRegistrationEntity["outcome"]
      }>([statement, ...this.c.var.revisions.access.guards])
    )[0]

    const row = result?.results[0]

    return row
      ? new OrganizationRegistrationEntity({
          idempotencyKey: row.idempotency_key,
          requestDigest: row.request_digest,
          organizationId: row.organization_id,
          revision: row.revision,
          outcome: row.outcome,
        })
      : null
  }

  /** 受付を記録する文。足した版を指すので、版を記録する文の後に並べる。 */
  prepareSave(receipt: OrganizationRegistrationEntity) {
    const idempotency_key = receipt.idempotencyKey
    const request_digest = receipt.requestDigest
    const organization_id = receipt.organizationId
    const revision = receipt.revision
    const outcome = receipt.outcome

    return toD1Statement(
      this.c.env.DB,
      sql`INSERT INTO ${receipts} (${sql.join(
        [
          receipts.actorAccountId,
          receipts.idempotencyKey,
          receipts.requestDigest,
          receipts.organizationId,
          receipts.revision,
          receipts.outcome,
          receipts.requestId,
          receipts.recordedAt,
        ].map((column) => sql.identifier(column.name)),
        sql`, `,
      )}) VALUES (${this.c.var.revisions.access.accountId}, ${idempotency_key}, ${request_digest}, ${organization_id}, ${revision}, ${outcome}, ${this.c.var.revisions.access.requestId}, ${this.c.var.revisions.access.now.toISOString()})`,
    )
  }

  /** 版を足さなかった登録の受付だけを記録する。照合した版が最新でなくなっていれば、同じバッチで取り消す。 */
  async save(receipt: OrganizationRegistrationEntity) {
    try {
      await this.c.env.DB.batch([
        ...this.c.var.revisions.access.guards,
        batchGuard(
          this.c.env.DB,
          isLatestCatalogRevision(
            { table: organizations, head: heads },
            { recordId: receipt.organizationId, revision: receipt.revision },
          ),
        ),
        this.prepareSave(receipt),
      ])

      return receipt.result
    } catch (error) {
      const stale = /malformed JSON/i.test(String(error))

      if (stale || (error instanceof Error && /constraint/i.test(error.message))) {
        return new ConflictError("catalog_write_conflict", undefined, { cause: error })
      }

      throw error
    }
  }
}

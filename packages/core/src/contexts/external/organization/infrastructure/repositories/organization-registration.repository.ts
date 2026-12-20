import { and, eq, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { organizationRegistrationReceipts as receipts } from "@open-base/core/database/schema/external/organization/organizations"
import { OrganizationRegistrationEntity } from "@open-base/core/external/organization/domain/entities/organization-registration.entity"
import type { CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

/** 組織の登録の受付。受付は書き換えず、消さない。 */
export class OrganizationRegistrationRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /** 同じ人の同じ冪等キーで受け付けた登録。 */
  async find(key: string) {
    const statement = toD1Statement(
      this.c.db,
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
          and(eq(receipts.actorAccountId, this.c.accountId), eq(receipts.idempotencyKey, key)),
        ),
    )
    const [result] = await this.c.db.batch<OrganizationRegistrationEntity["snapshot"]>([
      statement,
      ...this.c.guards,
    ])
    const row = result?.results[0]
    return row ? new OrganizationRegistrationEntity(row) : null
  }

  /** 受付を記録する文。足した版を指すので、版を記録する文の後に並べる。 */
  prepareSave(receipt: OrganizationRegistrationEntity) {
    const { idempotency_key, request_digest, organization_id, revision, outcome } = receipt.snapshot
    return toD1Statement(
      this.c.db,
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
      )}) VALUES (${this.c.accountId}, ${idempotency_key}, ${request_digest}, ${organization_id}, ${revision}, ${outcome}, ${this.c.requestId}, ${this.c.now.toISOString()})`,
    )
  }

  /** 版を足さなかった登録の受付だけを記録する。照合した版が変わっていれば記録しない。 */
  async save(receipt: OrganizationRegistrationEntity, references: readonly D1PreparedStatement[]) {
    try {
      await this.c.db.batch([...this.c.guards, ...references, this.prepareSave(receipt)])
      return receipt.result
    } catch (error) {
      const stale = references.length > 0 && /malformed JSON/i.test(String(error))
      if (stale || (error instanceof Error && /constraint/i.test(error.message)))
        return "catalog_write_conflict" as const
      throw error
    }
  }
}

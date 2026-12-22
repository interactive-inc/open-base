import { ConflictError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { and, eq, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import {
  personHeads as heads,
  personRegistrationReceipts as receipts,
  personRevisions as people,
} from "@open-base/core/database/schema/external/person/people"
import { PersonRegistrationEntity } from "@open-base/core/external/person/domain/entities/person-registration.entity"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { isLatestCatalogRevision } from "@open-base/core/lib/d1/is-latest-catalog-revision"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

/** 人物の登録の受付。受付は書き換えず、消さない。 */
export class PersonRegistrationRepository {
  constructor(private readonly c: Context) {}

  /** 同じ人の同じ冪等キーで受け付けた登録。 */
  async find(key: string) {
    const statement = toD1Statement(
      this.c.env.DB,
      new QueryBuilder()
        .select({
          idempotency_key: receipts.idempotencyKey,
          request_digest: receipts.requestDigest,
          person_id: receipts.personId,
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
        person_id: string
        revision: number
        outcome: PersonRegistrationEntity["outcome"]
      }>([statement, ...this.c.var.revisions.access.guards])
    )[0]

    const row = result?.results[0]

    return row
      ? new PersonRegistrationEntity({
          idempotencyKey: row.idempotency_key,
          requestDigest: row.request_digest,
          personId: row.person_id,
          revision: row.revision,
          outcome: row.outcome,
        })
      : null
  }

  /** 受付を記録する文。足した版を指すので、版を記録する文の後に並べる。 */
  prepareSave(receipt: PersonRegistrationEntity) {
    const idempotency_key = receipt.idempotencyKey
    const request_digest = receipt.requestDigest
    const person_id = receipt.personId
    const revision = receipt.revision
    const outcome = receipt.outcome

    return toD1Statement(
      this.c.env.DB,
      sql`INSERT INTO ${receipts} (${sql.join(
        [
          receipts.actorAccountId,
          receipts.idempotencyKey,
          receipts.requestDigest,
          receipts.personId,
          receipts.revision,
          receipts.outcome,
          receipts.requestId,
          receipts.recordedAt,
        ].map((column) => sql.identifier(column.name)),
        sql`, `,
      )}) VALUES (${this.c.var.revisions.access.accountId}, ${idempotency_key}, ${request_digest}, ${person_id}, ${revision}, ${outcome}, ${this.c.var.revisions.access.requestId}, ${this.c.var.revisions.access.now.toISOString()})`,
    )
  }

  /** 版を足さなかった登録の受付だけを記録する。照合した版が最新でなくなっていれば、同じバッチで取り消す。 */
  async save(receipt: PersonRegistrationEntity) {
    try {
      await this.c.env.DB.batch([
        ...this.c.var.revisions.access.guards,
        batchGuard(
          this.c.env.DB,
          isLatestCatalogRevision(
            { table: people, head: heads },
            { recordId: receipt.personId, revision: receipt.revision },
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

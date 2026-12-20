import { and, asc, eq, inArray, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { regulationAcknowledgments as acknowledgments } from "@open-base/core/database/schema/governance/regulation/regulations"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"

export type RegulationAcknowledgment = Readonly<{
  regulation_id: string
  revision: number
  employee_id: string
  acknowledged_at: string
}>

const columns = {
  regulation_id: acknowledgments.regulationId,
  revision: acknowledgments.revision,
  employee_id: acknowledgments.employeeId,
  acknowledged_at: acknowledgments.acknowledgedAt,
}

/** 従業員が確定の版を確認した記録。追記だけで、同じ人が同じ版を確認した記録は一つ。 */
export class RegulationAcknowledgmentRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /** 同じ冪等キーで記録した確認と、同じ人が同じ版を確認した記録を一度に読む。 */
  async load(input: Readonly<{ id: string; revision: number; employeeId: string; key: string }>) {
    const { db, guards, accountId } = this.c
    const [replay, existing] = await db.batch<RegulationAcknowledgment>([
      toD1Statement(
        db,
        new QueryBuilder()
          .select(columns)
          .from(acknowledgments)
          .where(
            and(
              eq(acknowledgments.actorAccountId, accountId),
              eq(acknowledgments.idempotencyKey, input.key),
            ),
          ),
      ),
      toD1Statement(
        db,
        new QueryBuilder()
          .select(columns)
          .from(acknowledgments)
          .where(
            and(
              eq(acknowledgments.regulationId, input.id),
              eq(acknowledgments.revision, input.revision),
              eq(acknowledgments.employeeId, input.employeeId),
            ),
          ),
      ),
      ...guards,
    ])
    return { replay: replay?.results[0] ?? null, existing: existing?.results[0] ?? null }
  }

  /** 規程のすべての確認を、版と従業員の順に読む。 */
  async list(regulationId: string): Promise<RegulationAcknowledgment[]> {
    const { db, guards } = this.c
    const [result] = await db.batch<RegulationAcknowledgment>([
      toD1Statement(
        db,
        new QueryBuilder()
          .select(columns)
          .from(acknowledgments)
          .where(eq(acknowledgments.regulationId, regulationId))
          .orderBy(asc(acknowledgments.revision), asc(acknowledgments.employeeId)),
      ),
      ...guards,
    ])
    if (!result) throw new Error("regulation_acknowledgments_unavailable")
    return result.results
  }

  /** 一人の従業員が、指定した規程のどれかの版を確認した記録。 */
  async listOwn(employeeId: string, regulationIds: readonly string[]) {
    if (!regulationIds.length) return []
    const { db, guards } = this.c
    const [result] = await db.batch<RegulationAcknowledgment>([
      toD1Statement(
        db,
        new QueryBuilder()
          .select(columns)
          .from(acknowledgments)
          .where(
            and(
              eq(acknowledgments.employeeId, employeeId),
              inArray(acknowledgments.regulationId, [...regulationIds]),
            ),
          ),
      ),
      ...guards,
    ])
    if (!result) throw new Error("regulation_acknowledgments_unavailable")
    return result.results
  }

  /** 確認を足す。確定の版と取り消していない周知の記録があることはtriggerで確かめる。 */
  async save(
    input: Readonly<{ id: string; revision: number; employeeId: string }>,
    key: string,
  ): Promise<RegulationAcknowledgment | "regulation_changed"> {
    const { db, guards, accountId, requestId, now } = this.c
    const acknowledgedAt = now.toISOString()
    const names = [
      acknowledgments.regulationId,
      acknowledgments.revision,
      acknowledgments.employeeId,
      acknowledgments.actorAccountId,
      acknowledgments.requestId,
      acknowledgments.idempotencyKey,
      acknowledgments.acknowledgedAt,
    ].map((column) => sql.identifier(column.name))
    const values = [
      input.id,
      input.revision,
      input.employeeId,
      accountId,
      requestId,
      key,
      acknowledgedAt,
    ]
    const insert = toD1Statement(
      db,
      sql`INSERT INTO ${acknowledgments} (${sql.join(names, sql`, `)}) VALUES (${sql.join(
        values.map((value) => sql`${value}`),
        sql`, `,
      )})`,
    )
    try {
      await db.batch([
        ...guards,
        insert,
        ...this.c.audit("regulation_acknowledgment", input.id, input.revision),
      ])
      return {
        regulation_id: input.id,
        revision: input.revision,
        employee_id: input.employeeId,
        acknowledged_at: acknowledgedAt,
      }
    } catch (error) {
      if (
        error instanceof Error &&
        /malformed JSON|regulation_acknowledgment_rejected|constraint/i.test(error.message)
      )
        return "regulation_changed"
      throw error
    }
  }
}

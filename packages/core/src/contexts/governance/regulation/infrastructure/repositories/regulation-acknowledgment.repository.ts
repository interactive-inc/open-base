import { ConflictError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { and, asc, eq, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { regulationAcknowledgments as acknowledgments } from "@open-base/core/database/schema/governance/regulation"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type RegulationAcknowledgment = Readonly<{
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
  constructor(private readonly c: Context) {}

  /** 同じ冪等キーで記録した確認と、同じ人が同じ版を確認した記録を一度に読む。 */
  async load(input: Readonly<{ id: string; revision: number; employeeId: string; key: string }>) {
    const batch2 = await this.c.env.DB.batch<RegulationAcknowledgment>([
      toD1Statement(
        this.c.env.DB,
        new QueryBuilder()
          .select(columns)
          .from(acknowledgments)
          .where(
            and(
              eq(acknowledgments.actorAccountId, this.c.var.revisions.access.accountId),
              eq(acknowledgments.idempotencyKey, input.key),
            ),
          ),
      ),
      toD1Statement(
        this.c.env.DB,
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
      ...this.c.var.revisions.access.guards,
    ])

    const replay = batch2[0]
    const existing = batch2[1]

    return { replay: replay?.results[0] ?? null, existing: existing?.results[0] ?? null }
  }

  /** 規程のすべての確認を、版と従業員の順に読む。 */
  async list(regulationId: string): Promise<RegulationAcknowledgment[]> {
    const result = (
      await this.c.env.DB.batch<RegulationAcknowledgment>([
        toD1Statement(
          this.c.env.DB,
          new QueryBuilder()
            .select(columns)
            .from(acknowledgments)
            .where(eq(acknowledgments.regulationId, regulationId))
            .orderBy(asc(acknowledgments.revision), asc(acknowledgments.employeeId)),
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    if (!result) {
      throw new Error("regulation_acknowledgments_unavailable")
    }

    return result.results
  }

  /** 一人の従業員が、指定した規程のどれかの版を確認した記録。規程の識別子は、D1の束縛の上限に届かないよう一つのJSONの値で渡す。 */
  async listOwn(employeeId: string, regulationIds: readonly string[]) {
    if (!regulationIds.length) {
      return []
    }

    const result = (
      await this.c.env.DB.batch<RegulationAcknowledgment>([
        toD1Statement(
          this.c.env.DB,
          new QueryBuilder()
            .select(columns)
            .from(acknowledgments)
            .where(
              and(
                eq(acknowledgments.employeeId, employeeId),
                sql`${acknowledgments.regulationId} IN (SELECT value FROM json_each(${JSON.stringify(regulationIds)}))`,
              ),
            ),
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    if (!result) {
      throw new Error("regulation_acknowledgments_unavailable")
    }

    return result.results
  }

  /** 確認を足す。確定の版と取り消していない周知の記録があることはtriggerで確かめる。 */
  async save(
    input: Readonly<{ id: string; revision: number; employeeId: string }>,
    key: string,
  ): Promise<RegulationAcknowledgment | ConflictError> {
    const acknowledgedAt = this.c.var.revisions.access.now.toISOString()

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
      this.c.var.revisions.access.accountId,
      this.c.var.revisions.access.requestId,
      key,
      acknowledgedAt,
    ]

    const insert = toD1Statement(
      this.c.env.DB,
      sql`INSERT INTO ${acknowledgments} (${sql.join(names, sql`, `)}) VALUES (${sql.join(
        values.map((value) => sql`${value}`),
        sql`, `,
      )})`,
    )

    try {
      await this.c.env.DB.batch([
        ...this.c.var.revisions.access.guards,
        insert,
        ...this.c.var.revisions.access.audit({
          targetType: "regulation_acknowledgment",
          targetId: input.id,
          revision: input.revision,
          action: "regulation_acknowledgment.record.saved",
        }),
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
      ) {
        return new ConflictError("regulation_changed")
      }

      throw error
    }
  }
}

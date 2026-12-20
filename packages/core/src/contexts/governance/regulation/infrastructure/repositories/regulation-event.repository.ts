import { and, asc, eq, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import {
  regulationEvents as events,
  regulationRevisions as regulations,
} from "@open-base/core/database/schema/governance/regulation/regulations"
import type {
  PlannedRegulationEvent,
  RegulationEvent,
} from "@open-base/core/governance/regulation/domain/regulation-event"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"

const columns = {
  id: events.id,
  regulation_id: events.regulationId,
  revision: events.revision,
  kind: events.kind,
  occurred_on: events.occurredOn,
  method: events.method,
  note: events.note,
  employee_id: events.employeeId,
  retracts_id: events.retractsId,
  recorded_at: events.recordedAt,
}

/** 規程の手続きの記録。追記だけで、取消も新しい記録として足す。 */
export class RegulationEventRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /** 規程のすべての手続きの記録を、記録した順に読む。同じ時刻の記録は追記した順に並べる。 */
  async list(regulationId: string): Promise<RegulationEvent[]> {
    const { db, guards } = this.c
    const [result] = await db.batch<RegulationEvent>([
      toD1Statement(
        db,
        new QueryBuilder()
          .select(columns)
          .from(events)
          .where(eq(events.regulationId, regulationId))
          .orderBy(asc(events.recordedAt), sql`rowid`),
      ),
      ...guards,
    ])
    if (!result) throw new Error("regulation_events_unavailable")
    return result.results
  }

  /** 同じ冪等キーで記録した手続きの記録。 */
  async replay(key: string): Promise<RegulationEvent | null> {
    const { db, guards, accountId } = this.c
    const [result] = await db.batch<RegulationEvent>([
      toD1Statement(
        db,
        new QueryBuilder()
          .select(columns)
          .from(events)
          .where(and(eq(events.actorAccountId, accountId), eq(events.idempotencyKey, key))),
      ),
      ...guards,
    ])
    return result?.results[0] ?? null
  }

  /**
   * 手続きの記録を足す。読んだ後に規程の版が増えていれば、同じバッチの検査で取り消す。確定の版、更新の担当者、
   * 取り消す記録はtriggerでも確かめる。`effects` は通知など、記録と同じバッチに並べる文。
   */
  async save(
    event: PlannedRegulationEvent,
    headRevision: number,
    key: string,
    effects: readonly D1PreparedStatement[],
  ): Promise<RegulationEvent | "regulation_changed"> {
    const { db, guards, accountId, requestId, now } = this.c
    const unchanged = batchGuard(
      db,
      sql`(SELECT max(${regulations.revision}) FROM ${regulations} WHERE ${regulations.recordId} = ${event.regulation_id}) = ${headRevision}`,
    )
    const recordedAt = now.toISOString()
    const names = [
      events.id,
      events.regulationId,
      events.revision,
      events.kind,
      events.occurredOn,
      events.method,
      events.note,
      events.employeeId,
      events.retractsId,
      events.actorAccountId,
      events.requestId,
      events.idempotencyKey,
      events.recordedAt,
    ].map((column) => sql.identifier(column.name))
    const values = [
      event.id,
      event.regulation_id,
      event.revision,
      event.kind,
      event.occurred_on,
      event.method,
      event.note,
      event.employee_id,
      event.retracts_id,
      accountId,
      requestId,
      key,
      recordedAt,
    ]
    const insert = toD1Statement(
      db,
      sql`INSERT INTO ${events} (${sql.join(names, sql`, `)}) VALUES (${sql.join(
        values.map((value) => sql`${value}`),
        sql`, `,
      )})`,
    )
    try {
      await db.batch([
        ...guards,
        unchanged,
        insert,
        ...effects,
        ...this.c.audit("regulation_event", event.regulation_id, event.revision),
      ])
      return { ...event, recorded_at: recordedAt }
    } catch (error) {
      if (
        error instanceof Error &&
        /malformed JSON|regulation_event_rejected|constraint/i.test(error.message)
      )
        return "regulation_changed"
      throw error
    }
  }
}

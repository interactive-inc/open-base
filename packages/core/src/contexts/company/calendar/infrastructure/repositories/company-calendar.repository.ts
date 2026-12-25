import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { companyCalendarRevisions as calendars } from "@open-base/core/database/schema/company/calendar"
import { CompanyCalendarEntity } from "@open-base/core/company/calendar/domain/entities/company-calendar.entity"
import { CompanyCalendarChangeValue } from "@open-base/core/company/calendar/domain/values/company-calendar-change.value"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import { z } from "zod"

/** 保存した版のJSONの形。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  year: z.number(),
  closed_weekdays: z.array(z.number()).readonly(),
  days: z
    .array(z.strictObject({ date: z.string(), kind: z.enum(["closed", "open"]), name: z.string() }))
    .readonly(),
  reason: z.string().optional(),
})

const storage = { table: calendars, target: null }

/** 休業日の暦の版を保存する。 */
export class CompanyCalendarRepository {
  constructor(private readonly c: Context) {}

  /** 暦の最新の版を年の順に返す。履歴では、一つの暦のすべての版を新しい順に返す。 */
  list(query: Omit<CatalogQuery, "search">) {
    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: () => sql`0`,
        order: sql`json_extract(current.snapshot_json, '$.year')`,
      },
      query,
    )
  }

  /** 同じ冪等キーで記録した版と、最新の版を読む。 */
  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(calendars, { id, key, compare: "latest" })

    return {
      replay: loaded.replay ? this.restore(loaded.replay.snapshot_json) : null,
      latest: loaded.current ? this.restore(loaded.current.snapshot_json) : null,
    }
  }

  /** 別の暦がその年を持つか。年は最初の版から変わらないので、最初の版だけを見る。 */
  isYearTaken(id: string, year: number): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${calendars}
        WHERE revision = 1 AND json_extract(snapshot_json, '$.year') = ${year} AND record_id != ${id})`,
    )
  }

  /** 最初の年から最後の年までの暦の、最新の版を年の順に返す。無い年は飛ばす。 */
  async findBetweenYears(
    first: number,
    last: number,
  ): Promise<ReadonlyArray<CompanyCalendarEntity>> {
    const rows = await toD1Statement(
      this.c.env.DB,
      sql`SELECT latest.snapshot_json FROM ${calendars} opened
        JOIN ${calendars} latest ON latest.record_id = opened.record_id
          AND latest.revision = (SELECT max(revision) FROM ${calendars} WHERE record_id = opened.record_id)
        WHERE opened.revision = 1 AND json_extract(opened.snapshot_json, '$.year') BETWEEN ${first} AND ${last}
        ORDER BY json_extract(opened.snapshot_json, '$.year')`,
    ).all<{ snapshot_json: string }>()

    return rows.results.map((row) => this.restore(row.snapshot_json))
  }

  save(calendar: CompanyCalendarEntity, key: string) {
    return this.c.var.revisions.save(storage, { command: this.toRow(calendar), key })
  }

  /** 暦を全ての版ごと消す。 */
  delete(command: RevisionToDelete) {
    return this.c.var.revisions.delete(storage, command)
  }

  private toRow(calendar: CompanyCalendarEntity): z.infer<typeof rowSchema> {
    return {
      id: calendar.id,
      expected_revision: calendar.version.expected_revision,
      year: calendar.version.year,
      closed_weekdays: calendar.version.closed_weekdays,
      days: calendar.version.days,
      reason: calendar.version.reason,
    }
  }

  private restore(json: string) {
    return new CompanyCalendarEntity({
      version: new CompanyCalendarChangeValue(rowSchema.parse(JSON.parse(json))),
    })
  }
}

import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { and, eq, sql } from "drizzle-orm"
import { QueryBuilder, alias } from "drizzle-orm/sqlite-core"
import { journalPeriodRevisions as periods } from "@open-base/core/database/schema/accounting/journal"
import { z } from "zod"
import { JournalPeriodEntity } from "@open-base/core/accounting/journal/domain/entities/journal-period.entity"
import { PeriodChangeValue } from "@open-base/core/accounting/journal/domain/values/period-change.value"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: periods, target: "journal_period" }

/** 保存した版のJSONの形。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  period: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("month"), month: z.string() }),
    z.strictObject({ type: z.literal("year"), starts_on: z.string(), ends_on: z.string() }),
  ]),
  status: z.enum(["open", "closed"]),
  pending: z.enum(["close", "reopen"]).nullable(),
  change: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("close_requested") }),
    z.strictObject({ type: z.literal("closed"), application_number: z.number() }),
    z.strictObject({ type: z.literal("reopen_requested") }),
    z.strictObject({ type: z.literal("reopened"), application_number: z.number() }),
    z.strictObject({ type: z.literal("withdrawn") }),
  ]),
  reason: z.string(),
  period_key: z.string(),
  starts_on: z.string(),
  ends_on: z.string(),
  month_count: z.number(),
  requested_by: z.uuid(),
  approval: z
    .strictObject({
      application_number: z.number().int().positive().max(2147483647),
      period_revision: z.number().int().min(1),
      action: z.enum(["close", "reopen"]),
    })
    .nullable(),
})

export class JournalPeriodRepository {
  constructor(private readonly c: Context) {}

  /** 検索語は期間の識別（`month:2027-04` など）に一致させる。申請中の版には申請の本文を付ける。 */
  async list(query: CatalogQuery) {
    const rows = await this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: (search) => sql`json_extract(current.snapshot_json,'$.period_key')=${search}`,
      },
      query,
    )

    return rows.map((row) => {
      const snapshot = omitKeys(row, [
        "record_id",
        "revision",
        "actor_account_id",
        "recorded_at",
        "request_id",
      ])

      const period = this.restore({ ...snapshot, expected_revision: row.revision - 1 })

      return { ...row, approval_payload: period.approvalPayload }
    })
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(periods, {
      id,
      key,
      compare: "latest",
    })

    return {
      replay: loaded.replay ? this.parse(loaded.replay) : null,
      latest: loaded.current ? this.parse(loaded.current) : null,
      recordedAt: loaded.current?.recorded_at ?? null,
    }
  }

  /** 範囲が重なる期間の最新の版。締めの照合に使い、利用者には返さない。 */
  async findOverlapping(startsOn: string, endsOn: string): Promise<JournalPeriodEntity[]> {
    const latest = alias(periods, "latest")

    const statement = toD1Statement(
      this.c.env.DB,
      new QueryBuilder()
        .select({ snapshot_json: periods.snapshotJson })
        .from(periods)
        .where(
          and(
            sql`json_extract(${periods.snapshotJson}, '$.starts_on') <= ${endsOn}`,
            sql`json_extract(${periods.snapshotJson}, '$.ends_on') >= ${startsOn}`,
            eq(
              periods.revision,
              new QueryBuilder()
                .select({ revision: sql<number>`max(${latest.revision})` })
                .from(latest)
                .where(eq(latest.recordId, periods.recordId)),
            ),
          ),
        ),
    )

    const result = (
      await this.c.env.DB.batch<{ snapshot_json: string }>([
        statement,
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    if (!result) {
      throw new Error("journal_period_read_unavailable")
    }

    return result.results.map((row) => this.parse(row))
  }

  save(period: JournalPeriodEntity, key: string) {
    return this.c.var.revisions.save(storage, { command: this.toRow(period), key })
  }

  private toRow(period: JournalPeriodEntity): z.infer<typeof rowSchema> {
    return {
      id: period.version.id,
      expected_revision: period.version.expected_revision,
      period: period.version.period,
      status: period.version.status,
      pending: period.version.pending,
      change: period.version.change,
      reason: period.version.reason,
      period_key: period.version.range.period_key,
      starts_on: period.version.range.starts_on,
      ends_on: period.version.range.ends_on,
      month_count: period.version.range.month_count,
      requested_by: period.requestedBy,
      approval: period.approval,
    }
  }

  private parse(row: Readonly<{ snapshot_json: string }>) {
    return this.restore(JSON.parse(row.snapshot_json))
  }

  /** 保存したJSONから版を組み立てる。期間の範囲は版から決まるので、食い違う行は壊れた記録として断る。 */
  private restore(stored: unknown) {
    const row = rowSchema.parse(stored)

    const command = new PeriodChangeValue(
      omitKeys(row, [
        "period_key",
        "starts_on",
        "ends_on",
        "month_count",
        "requested_by",
        "approval",
      ]),
    )

    if (
      command.range.period_key !== row.period_key ||
      command.range.starts_on !== row.starts_on ||
      command.range.ends_on !== row.ends_on ||
      command.range.month_count !== row.month_count
    ) {
      throw new Error("inconsistent journal period")
    }

    return new JournalPeriodEntity({
      version: command,
      requestedBy: row.requested_by,
      approval: row.approval,
    })
  }
}

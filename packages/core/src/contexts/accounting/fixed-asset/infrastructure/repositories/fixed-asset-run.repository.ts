import { ApplicationError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql, type SQL } from "drizzle-orm"
import { fixedAssetRunRevisions as runs } from "@open-base/core/database/schema/accounting/fixed-asset"
import { z } from "zod"
import { FixedAssetRunEntity } from "@open-base/core/accounting/fixed-asset/domain/entities/fixed-asset-run.entity"
import { DepreciationLineValue } from "@open-base/core/accounting/fixed-asset/domain/values/depreciation-line.value"
import { FixedAssetRunChangeValue } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-run-change.value"
import { SmallAssetCapAdapter } from "@open-base/core/accounting/fixed-asset/infrastructure/adapters/small-asset-cap.adapter"
import { JournalDrafts } from "@open-base/core/accounting/journal/interface/operations/journal-drafts"
import { ReadJournalDateClosure } from "@open-base/core/accounting/journal/interface/queries/read-journal-date-closure"
import type { FixedAssetJournal } from "@open-base/core/accounting/fixed-asset/domain/services/fixed-asset-journal.service"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"

const storage = { table: runs, target: "fixed_asset_run" }

/** 保存した記録のJSONの形。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.literal(0),
  fiscal_year: z.strictObject({ starts_on: z.string(), ends_on: z.string() }),
  through_month: z.string(),
  reason: z.string(),
  lines: z
    .array(
      z.strictObject({
        from_month: z.string(),
        to_month: z.string(),
        fiscal_year: z.strictObject({ starts_on: z.string(), ends_on: z.string() }),
        amount_yen: z.number(),
        accumulated_yen: z.number(),
        fy_accumulated_before_yen: z.number(),
        revised_base_yen: z.number().nullable(),
        elapsed_months: z.number().nullable(),
        book_after_yen: z.number(),
        cost_yen: z.number(),
        fixed_asset_id: z.uuid(),
        fixed_asset_revision: z.number().int().positive(),
        method: z.enum([
          "straight_line",
          "declining_balance",
          "lump_sum",
          "immediate",
          "immediate_sme",
        ]),
      }),
    )
    .min(1)
    .max(FixedAssetRunEntity.MAX_LINES),
  total_yen: z.number(),
  entry_date: z.string(),
  journal_entry: z.strictObject({ id: z.uuid(), revision: z.literal(1) }).nullable(),
  remaining: z.boolean(),
})

type FixedAssetRunQuery = CatalogQuery &
  Readonly<{
    through_month?: string
    /** 事業年度の初日で絞る。 */
    fiscal_year_starts_on?: string
  }>

export class FixedAssetRunRepository {
  constructor(private readonly c: Context) {}

  /** 検索語は理由に一致させる。 */
  list(query: FixedAssetRunQuery) {
    const conditions: SQL[] = []

    if (query.through_month !== undefined) {
      conditions.push(
        sql`json_extract(current.snapshot_json, '$.through_month') = ${query.through_month}`,
      )
    }

    if (query.fiscal_year_starts_on !== undefined) {
      conditions.push(
        sql`json_extract(current.snapshot_json, '$.fiscal_year.starts_on') = ${query.fiscal_year_starts_on}`,
      )
    }

    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(json_extract(current.snapshot_json, '$.reason')), lower(${search})) > 0`,
        scope: conditions.length ? sql.join(conditions, sql` AND `) : undefined,
      },
      query,
    )
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(runs, {
      id,
      key,
      compare: "latest",
    })

    return {
      replay: loaded.replay ? this.parse(loaded.replay) : null,
      latest: loaded.current ? this.parse(loaded.current) : null,
    }
  }

  /**
   * 記録を足す。`journal` は同じバッチで作る仕訳の下書き。仕訳の期間を締めていないことと、特例の資産の事業年度の
   * 上限は、保存の時の状態で確かめる。
   */
  async save(
    run: FixedAssetRunEntity,
    key: string,
    journal: ReturnType<FixedAssetJournal["depreciation"]>,
  ) {
    const prepared = journal ? await new JournalDrafts(this.c).prepare(journal, key) : null

    if (prepared instanceof ApplicationError) {
      return prepared
    }

    const closure = await new ReadJournalDateClosure(this.c).execute({ date: run.entryDate })

    const cap = run.smeCap
      ? [
          new SmallAssetCapAdapter(this.c).requireWithin({
            fiscalYearStartsOn: run.version.fiscal_year.starts_on,
            addingYen: run.smeCap.addingYen,
            capYen: run.smeCap.capYen,
          }),
        ]
      : []

    return this.c.var.revisions.save(storage, {
      command: this.toRow(run),
      key,
      references: [closure.guard, ...cap, ...(prepared?.statements ?? [])],
    })
  }

  /** 再送は保存した文字列で比べるので、項目の順を変えない。 */
  private toRow(run: FixedAssetRunEntity) {
    return {
      id: run.version.id,
      expected_revision: run.version.expected_revision,
      fiscal_year: run.version.fiscal_year,
      through_month: run.version.through_month,
      reason: run.version.reason,
      lines: run.lines.map((line) => ({
        from_month: line.depreciation.from_month,
        to_month: line.depreciation.to_month,
        fiscal_year: line.depreciation.fiscal_year,
        amount_yen: line.depreciation.amount_yen,
        accumulated_yen: line.depreciation.accumulated_yen,
        fy_accumulated_before_yen: line.depreciation.fy_accumulated_before_yen,
        revised_base_yen: line.depreciation.revised_base_yen,
        elapsed_months: line.depreciation.elapsed_months,
        book_after_yen: line.depreciation.book_after_yen,
        cost_yen: line.depreciation.cost_yen,
        fixed_asset_id: line.assetId,
        fixed_asset_revision: line.assetRevision,
        method: line.method,
      })),
      total_yen: run.totalYen,
      entry_date: run.entryDate,
      journal_entry: run.journalEntry,
      remaining: run.remaining,
    }
  }

  private parse(value: Readonly<{ snapshot_json: string }>) {
    const row = rowSchema.parse(JSON.parse(value.snapshot_json))

    const run = new FixedAssetRunEntity({
      version: new FixedAssetRunChangeValue({
        id: row.id,
        expected_revision: row.expected_revision,
        fiscal_year: row.fiscal_year,
        through_month: row.through_month,
        reason: row.reason,
      }),
      lines: row.lines.map((line) => ({
        assetId: line.fixed_asset_id,
        assetRevision: line.fixed_asset_revision,
        method: line.method,
        depreciation: new DepreciationLineValue({
          from_month: line.from_month,
          to_month: line.to_month,
          fiscal_year: line.fiscal_year,
          amount_yen: line.amount_yen,
          accumulated_yen: line.accumulated_yen,
          fy_accumulated_before_yen: line.fy_accumulated_before_yen,
          revised_base_yen: line.revised_base_yen,
          elapsed_months: line.elapsed_months,
          book_after_yen: line.book_after_yen,
          cost_yen: line.cost_yen,
        }),
      })),
      journalEntry: row.journal_entry,
      remaining: row.remaining,
      smeCap: null,
    })

    if (run.totalYen !== row.total_yen || run.entryDate !== row.entry_date) {
      throw new Error("inconsistent fixed asset run")
    }

    return run
  }
}

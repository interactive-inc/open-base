import { ApplicationError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { sql, type SQL } from "drizzle-orm"
import { z } from "zod"
import {
  fixedAssetDepreciations as depreciations,
  fixedAssetRevisions as assets,
} from "@open-base/core/database/schema/accounting/fixed-asset/fixed-assets"
import {
  fixedAssetSnapshotSchema,
  type FixedAssetSnapshot,
  FixedAssetEntity,
} from "@open-base/core/accounting/fixed-asset/domain/entities/fixed-asset.entity"
import type { FixedAssetRunCandidate } from "@open-base/core/accounting/fixed-asset/domain/entities/fixed-asset-run.entity"
import type { DepreciationState } from "@open-base/core/accounting/fixed-asset/lib/depreciation/compute-depreciation"
import type { FiscalYear } from "@open-base/core/accounting/fixed-asset/lib/depreciation/fixed-asset-month-rules"
import { SmallAssetCap } from "@open-base/core/accounting/fixed-asset/lib/depreciation/check-sme-cap"
import { SmallAssetCapAdapter } from "@open-base/core/accounting/fixed-asset/infrastructure/adapters/small-asset-cap.adapter"
import { JournalDrafts } from "@open-base/core/accounting/journal/interface/operations/journal-drafts"
import { ReadJournalDateClosure } from "@open-base/core/accounting/journal/interface/queries/read-journal-date-closure"
import type { FixedAssetJournal } from "@open-base/core/accounting/fixed-asset/domain/services/fixed-asset-journal.service"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: assets, target: "fixed_asset" }
const parse = (row: { snapshot_json: string }) =>
  fixedAssetSnapshotSchema.parse(JSON.parse(row.snapshot_json))

type FixedAssetQuery = CatalogQuery &
  Readonly<{
    status?: FixedAssetSnapshot["status"]
    method?: FixedAssetSnapshot["method"]
    organization_unit_id?: string
    municipality?: string
  }>

const stateRow = z.object({
  to_month: z.string(),
  fiscal_starts_on: z.string(),
  fiscal_ends_on: z.string(),
  accumulated_yen: z.number().int(),
  fy_accumulated_before_yen: z.number().int(),
  revised_base_yen: z.number().int().nullable(),
  elapsed_months: z.number().int().nullable(),
  book_after_yen: z.number().int(),
})

const recordRow = stateRow.extend({
  from_month: z.string(),
  fixed_asset_revision: z.number().int(),
  source: z.enum(["run", "disposal"]),
  source_record_id: z.string(),
  source_revision: z.number().int(),
  method: z.string(),
  amount_yen: z.number().int(),
  cost_yen: z.number().int(),
  recorded_at: z.string(),
})

function stateOf(row: z.infer<typeof stateRow>): DepreciationState {
  return {
    to_month: row.to_month,
    fiscal_year: { starts_on: row.fiscal_starts_on, ends_on: row.fiscal_ends_on },
    accumulated_yen: row.accumulated_yen,
    fy_accumulated_before_yen: row.fy_accumulated_before_yen,
    revised_base_yen: row.revised_base_yen,
    elapsed_months: row.elapsed_months,
    book_after_yen: row.book_after_yen,
  }
}

/** 最新の版の固定資産。表の別名は `a`。 */
const latest = sql`a.revision = (SELECT max(head.revision) FROM ${assets} head WHERE head.record_id = a.record_id)`
/** 資産の最後に記録した償却。表の別名は `d`。 */
const lastRecord = sql`d.fixed_asset_record_id = a.record_id AND d.to_month = (
  SELECT max(x.to_month) FROM ${depreciations} x WHERE x.fixed_asset_record_id = a.record_id
)`

export class FixedAssetRepository {
  constructor(private readonly c: Context) {}

  private async all<T>(statement: SQL): Promise<T[]> {
    const result = (
      await this.c.env.DB.batch<T>([
        toD1Statement(this.c.env.DB, statement),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    if (!result) {
      throw new Error("fixed_asset_read_unavailable")
    }

    return result.results
  }

  /** 検索語は名前と種類に一致させる。申請の版には、承認に回す本文を付ける。 */
  async list(query: FixedAssetQuery) {
    const conditions: SQL[] = []

    const field = (path: string, value: string | undefined) => {
      if (value !== undefined) {
        conditions.push(sql`json_extract(current.snapshot_json, ${path}) = ${value}`)
      }
    }

    field("$.status", query.status)
    field("$.method", query.method)
    field("$.organization_unit_id", query.organization_unit_id)
    field("$.location.municipality", query.municipality)

    const rows = await this.c.var.revisions.read<FixedAssetSnapshot>(
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(json_extract(current.snapshot_json, '$.category')), lower(${search})) > 0`,
        scope: conditions.length ? sql.join(conditions, sql` AND `) : undefined,
      },
      query,
    )

    return rows.map((row) => {
      const revision = row.revision

      const snapshot = omitKeys(row, [
        "record_id",
        "revision",
        "actor_account_id",
        "recorded_at",
        "request_id",
      ])

      const parsed = fixedAssetSnapshotSchema.parse({
        ...snapshot,
        expected_revision: revision - 1,
      })

      return { ...row, approval_payload: FixedAssetEntity.approvalPayloadOf(parsed) }
    })
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(assets, {
      id,
      key,
      compare: "latest",
    })

    const replay = loaded.replay
    const current = loaded.current

    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
      recordedAt: current?.recorded_at ?? null,
    }
  }

  /** 資産の最後に記録した償却。無ければ null。 */
  async lastDepreciation(id: string): Promise<DepreciationState | null> {
    const rows = await this.all<unknown>(
      sql`SELECT d.to_month, d.fiscal_starts_on, d.fiscal_ends_on, d.accumulated_yen, d.fy_accumulated_before_yen,
          d.revised_base_yen, d.elapsed_months, d.book_after_yen
        FROM ${depreciations} d WHERE d.fixed_asset_record_id = ${id}
        ORDER BY d.to_month DESC LIMIT 1`,
    )

    return rows[0] ? stateOf(stateRow.parse(rows[0])) : null
  }

  /** 資産の最新の版と、記録した償却を古い順に。資産が無ければ null。 */
  async history(id: string) {
    const batch2 = await this.c.env.DB.batch<Record<string, unknown>>([
      toD1Statement(
        this.c.env.DB,
        sql`SELECT a.revision, a.snapshot_json FROM ${assets} a WHERE a.record_id = ${id} AND ${latest}`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`SELECT * FROM ${depreciations} WHERE fixed_asset_record_id = ${id} ORDER BY to_month`,
      ),
      ...this.c.var.revisions.access.guards,
    ])

    const head = batch2[0]
    const records = batch2[1]
    const row = head?.results[0]

    if (!row) {
      return null
    }

    const parsed = z.object({ revision: z.number().int(), snapshot_json: z.string() }).parse(row)
    const items = (records?.results ?? []).map((item) => recordRow.parse(item))

    return {
      revision: parsed.revision,
      snapshot: parse(parsed),
      records: items.map((item) => ({
        ...item,
        fiscal_year: { starts_on: item.fiscal_starts_on, ends_on: item.fiscal_ends_on },
      })),
      last: items.length ? stateOf(items[items.length - 1]!) : null,
    }
  }

  /**
   * 償却を記録する候補。最新の版が使用中の資産と、除却しても損金の算入を続ける一括償却資産のうち、`through` の月
   * までに供用し、その月まで記録しておらず、償却を終えていないもの。識別子の順に `limit` 件まで。
   */
  async candidates(through: string, limit: number): Promise<FixedAssetRunCandidate[]> {
    const rows = await this.all<unknown>(
      sql`SELECT a.revision AS revision, a.snapshot_json AS snapshot_json, d.to_month, d.fiscal_starts_on,
          d.fiscal_ends_on, d.accumulated_yen, d.fy_accumulated_before_yen, d.revised_base_yen, d.elapsed_months,
          d.book_after_yen
        FROM ${assets} a LEFT JOIN ${depreciations} d ON ${lastRecord}
        WHERE ${latest}
          AND (
            json_extract(a.snapshot_json, '$.status') = 'in_service'
            OR (json_extract(a.snapshot_json, '$.method') = 'lump_sum'
              AND json_extract(a.snapshot_json, '$.status') IN ('disposed', 'sold'))
          )
          AND substr(json_extract(a.snapshot_json, '$.service_started_on'), 1, 7) <= ${through}
          AND (d.to_month IS NULL OR d.to_month < ${through})
          AND (
            d.to_month IS NULL
            OR d.cost_yen != json_extract(a.snapshot_json, '$.acquisition_cost_yen')
            OR d.book_after_yen > json_extract(a.snapshot_json, '$.residual_yen')
          )
        ORDER BY a.record_id LIMIT ${limit}`,
    )

    return rows.map((value) => {
      const row = z
        .object({
          revision: z.number().int(),
          snapshot_json: z.string(),
          to_month: z.string().nullable(),
        })
        .passthrough()
        .parse(value)

      return {
        snapshot: parse(row),
        revision: row.revision,
        last: row.to_month === null ? null : stateOf(stateRow.parse(row)),
      }
    })
  }

  /** 事業年度に特例で一度に損金にした取得価額の合計。 */
  async smeUsage(year: FiscalYear) {
    const rows = await this.all<{ total: unknown }>(
      sql`SELECT coalesce(sum(amount_yen), 0) AS total FROM ${depreciations}
        WHERE fiscal_starts_on = ${year.starts_on} AND method = 'immediate_sme'`,
    )

    return z
      .number()
      .int()
      .parse(rows[0]?.total ?? 0)
  }

  /**
   * ある日に持っていた資産のうち、償却資産の申告の種類を持つもの。登録を済ませ、その日までに取得し、その日より前に
   * 除却も売却もしていない資産。少額の資産と一括償却資産は数だけを返す。
   */
  async heldOn(date: string, limit: number) {
    const held = sql`${latest}
      AND json_extract(a.snapshot_json, '$.status') IN ('in_service', 'disposed', 'sold')
      AND json_type(a.snapshot_json, '$.property_tax_class') = 'text'
      AND json_extract(a.snapshot_json, '$.acquired_on') <= ${date}
      AND (
        json_extract(a.snapshot_json, '$.status') = 'in_service'
        OR json_extract(a.snapshot_json, '$.disposal.on') >= ${date}
      )`

    const batch2 = await this.c.env.DB.batch<Record<string, unknown>>([
      toD1Statement(
        this.c.env.DB,
        sql`SELECT a.revision AS revision, a.snapshot_json AS snapshot_json FROM ${assets} a
          WHERE ${held} AND json_extract(a.snapshot_json, '$.method') NOT IN ('lump_sum', 'immediate')
          ORDER BY json_extract(a.snapshot_json, '$.location.municipality'), a.record_id LIMIT ${limit}`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`SELECT json_extract(a.snapshot_json, '$.method') AS method, count(*) AS count FROM ${assets} a
          WHERE ${held} AND json_extract(a.snapshot_json, '$.method') IN ('lump_sum', 'immediate')
          GROUP BY json_extract(a.snapshot_json, '$.method')`,
      ),
      ...this.c.var.revisions.access.guards,
    ])

    const listed = batch2[0]
    const counted = batch2[1]
    const row = z.object({ revision: z.number().int(), snapshot_json: z.string() })
    const count = z.object({ method: z.enum(["lump_sum", "immediate"]), count: z.number().int() })

    return {
      assets: (listed?.results ?? []).map((value) => {
        const parsed = row.parse(value)

        return { revision: parsed.revision, snapshot: parse(parsed) }
      }),
      excluded: Object.fromEntries(
        (counted?.results ?? []).map((value) => {
          const parsed = count.parse(value)

          return [parsed.method, parsed.count]
        }),
      ) as Partial<Record<"lump_sum" | "immediate", number>>,
    }
  }

  /**
   * 版を一つ足す。`journal` は同じバッチで作る仕訳の下書き。除却と売却の記録では、仕訳の期間を締めていないことと、
   * 特例の資産の事業年度の上限を、保存の時の状態で確かめる。
   */
  async save(
    asset: FixedAssetEntity,
    key: string,
    journal: ReturnType<FixedAssetJournal["entry"]> | null,
  ) {
    const prepared = journal ? await new JournalDrafts(this.c).prepare(journal, key) : null

    if (prepared instanceof ApplicationError) {
      return prepared
    }

    return this.c.var.revisions.save(storage, {
      command: asset.toSnapshot(),
      key,
      references: [
        ...(await this.openPeriod(asset)),
        ...this.smallAssetCap(asset),
        ...(prepared?.statements ?? []),
      ],
    })
  }

  private async openPeriod(asset: FixedAssetEntity) {
    if (asset.change.type !== "disposed" || !asset.disposal) {
      return []
    }

    const closure = await new ReadJournalDateClosure(this.c).execute({ date: asset.disposal.on })

    return [closure.guard]
  }

  private smallAssetCap(asset: FixedAssetEntity) {
    const disposal = asset.change.type === "disposed" ? asset.disposal : null
    const addingYen = asset.disposalResult?.catch_up?.amount_yen ?? 0
    const cap = asset.rule.sme_annual_cap_yen

    if (!disposal || asset.method !== "immediate_sme" || addingYen <= 0 || cap === null) {
      return []
    }

    return [
      new SmallAssetCapAdapter(this.c).requireWithin({
        fiscalYearStartsOn: disposal.fiscal_year.starts_on,
        addingYen,
        capYen: SmallAssetCap.smeCapOf(cap, disposal.fiscal_year),
      }),
    ]
  }
}

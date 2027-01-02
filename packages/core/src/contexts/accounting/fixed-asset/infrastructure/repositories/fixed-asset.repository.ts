import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { ApplicationError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { sql, type SQL } from "drizzle-orm"
import { z } from "zod"
import {
  fixedAssetDepreciations as depreciations,
  fixedAssetRevisions as assets,
} from "@open-base/core/database/schema/accounting/fixed-asset"
import { FixedAssetEntity } from "@open-base/core/accounting/fixed-asset/domain/entities/fixed-asset.entity"
import { DepreciationLineValue } from "@open-base/core/accounting/fixed-asset/domain/values/depreciation-line.value"
import { FixedAssetChangeValue } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-change.value"
import { SmallAssetCapAdapter } from "@open-base/core/accounting/fixed-asset/infrastructure/adapters/small-asset-cap.adapter"
import { JournalDrafts } from "@open-base/core/accounting/journal/interface/operations/journal-drafts"
import { ReadJournalDateClosure } from "@open-base/core/accounting/journal/interface/queries/read-journal-date-closure"
import type { FixedAssetJournal } from "@open-base/core/accounting/fixed-asset/domain/services/fixed-asset-journal.service"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: assets, target: "fixed_asset" }

const yearSchema = z.strictObject({ starts_on: z.string(), ends_on: z.string() })

/** 資産の内容。訂正の申請の版は、承認を待つ内容も同じ形で持つ。 */
const contentSchema = z.strictObject({
  name: z.string(),
  category: z.string(),
  acquired_on: z.string(),
  service_started_on: z.string(),
  acquisition_cost_yen: z.number(),
  method: z.enum(["straight_line", "declining_balance", "lump_sum", "immediate", "immediate_sme"]),
  useful_life_years: z.number().nullable(),
  property_tax_class: z
    .enum(["structure", "machinery", "vessel", "aircraft", "vehicle", "tools_furniture"])
    .nullable(),
  organization_unit_id: z.string().nullable(),
  equipment: z.strictObject({ id: z.uuid(), revision: z.number().int().positive() }).optional(),
  location: z.strictObject({ municipality: z.string(), detail: z.string().nullable() }),
  opening: z
    .strictObject({
      on: z.string(),
      accumulated_yen: z.number(),
      revised_base_yen: z.number().nullable(),
    })
    .nullable(),
  /** あたらない資産は持たない。 */
  acquisition_fiscal_year: yearSchema.optional(),
  non_core_lending: z.literal(true).optional(),
})

/** 保存した版のJSONの形。 */
const rowSchema = contentSchema.extend({
  id: z.string(),
  expected_revision: z.number(),
  correction: contentSchema.nullable(),
  disposal: z
    .strictObject({
      kind: z.enum(["disposed", "sold"]),
      on: z.string(),
      fiscal_year: yearSchema,
      proceeds_yen: z.number(),
      reason: z.string(),
    })
    .nullable(),
  change: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("drafted") }),
    z.strictObject({ type: z.literal("registered"), application_number: z.number().nullable() }),
    z.strictObject({ type: z.literal("correction_requested") }),
    z.strictObject({ type: z.literal("corrected"), application_number: z.number().nullable() }),
    z.strictObject({ type: z.literal("disposal_requested") }),
    z.strictObject({ type: z.literal("disposed"), application_number: z.number() }),
    z.strictObject({ type: z.literal("withdrawn") }),
  ]),
  reason: z.string(),
  status: z.enum(["pending", "in_service", "disposed", "sold", "withdrawn"]),
  pending: z.enum(["register", "correct", "dispose"]).nullable(),
  requested_by: z.uuid(),
  basis: z
    .strictObject({
      revision: z.number().int().positive(),
      application_number: z.number().int().positive().max(2147483647).nullable(),
    })
    .nullable(),
  rule_version: z.string().min(1).max(100),
  residual_yen: z.number().int().min(0).max(1),
  disposal_result: z
    .strictObject({
      catch_up: z
        .strictObject({
          from_month: z.string(),
          to_month: z.string(),
          fiscal_year: yearSchema,
          amount_yen: z.number(),
          accumulated_yen: z.number(),
          fy_accumulated_before_yen: z.number(),
          revised_base_yen: z.number().nullable(),
          elapsed_months: z.number().nullable(),
          book_after_yen: z.number(),
          cost_yen: z.number(),
        })
        .nullable(),
      accumulated_yen: z.number(),
      book_value_yen: z.number(),
      gain_yen: z.number(),
      loss_yen: z.number(),
      journal_entry: z.strictObject({ id: z.uuid(), revision: z.literal(1) }).nullable(),
    })
    .nullable(),
})

type FixedAssetQuery = CatalogQuery &
  Readonly<{
    status?: FixedAssetEntity["status"]
    method?: FixedAssetChangeValue["method"]
    organization_unit_id?: string
    equipment_id?: string
    municipality?: string
  }>

/** 償却の台帳の行。償却の記録（run）と、除却の月までの償却（disposal）から写す。 */
const recordRow = z.object({
  to_month: z.string(),
  fiscal_starts_on: z.string(),
  fiscal_ends_on: z.string(),
  accumulated_yen: z.number().int(),
  fy_accumulated_before_yen: z.number().int(),
  revised_base_yen: z.number().int().nullable(),
  elapsed_months: z.number().int().nullable(),
  book_after_yen: z.number().int(),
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

/** 最後に記録した償却だけを読むときの列。 */
const lineRow = recordRow.omit({
  fixed_asset_revision: true,
  source: true,
  source_record_id: true,
  source_revision: true,
  method: true,
  recorded_at: true,
})

const lineColumns = sql`d.from_month, d.to_month, d.fiscal_starts_on, d.fiscal_ends_on, d.amount_yen, d.accumulated_yen,
  d.fy_accumulated_before_yen, d.revised_base_yen, d.elapsed_months, d.book_after_yen, d.cost_yen`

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

    if (query.equipment_id) {
      conditions.push(
        sql`json_extract(current.snapshot_json,'$.equipment.id')=${query.equipment_id}`,
      )
    }

    field("$.status", query.status)
    field("$.method", query.method)
    field("$.organization_unit_id", query.organization_unit_id)
    field("$.location.municipality", query.municipality)

    const rows = await this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(json_extract(current.snapshot_json, '$.category')), lower(${search})) > 0`,
        scope: conditions.length ? sql.join(conditions, sql` AND `) : undefined,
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

      const asset = this.restore({ ...snapshot, expected_revision: row.revision - 1 })

      return { ...row, rule_review: asset.ruleReview, approval_payload: asset.approvalPayload }
    })
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(assets, {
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

  /** 資産の最後に記録した償却。無ければ null。 */
  async lastDepreciation(id: string) {
    const rows = await this.all<unknown>(
      sql`SELECT ${lineColumns}
        FROM ${depreciations} d WHERE d.fixed_asset_record_id = ${id}
        ORDER BY d.to_month DESC LIMIT 1`,
    )

    return rows[0] ? this.toLine(lineRow.parse(rows[0])) : null
  }

  /** 資産の最新の版と、記録した償却を古い順に。資産が無ければ null。 */
  async history(id: string) {
    const batch2 = await this.c.env.DB.batch<Record<string, unknown>>([
      toD1Statement(
        this.c.env.DB,
        sql`SELECT a.snapshot_json FROM ${assets} a WHERE a.record_id = ${id} AND ${latest}`,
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

    const items = (records?.results ?? []).map((item) => recordRow.parse(item))

    return {
      asset: this.parse(z.object({ snapshot_json: z.string() }).parse(row)),
      records: items.map((item) => ({
        ...item,
        fiscal_year: { starts_on: item.fiscal_starts_on, ends_on: item.fiscal_ends_on },
      })),
      last: items.length ? this.toLine(items[items.length - 1]!) : null,
    }
  }

  /**
   * 償却を記録する候補。最新の版が使用中の資産と、除却しても損金の算入を続ける一括償却資産のうち、`through` の月
   * までに供用し、その月まで記録しておらず、償却を終えていないもの。識別子の順に `limit` 件まで。
   */
  async candidates(through: string, limit: number) {
    const rows = await this.all<unknown>(
      sql`SELECT a.snapshot_json AS snapshot_json, ${lineColumns}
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
        .looseObject({ snapshot_json: z.string(), to_month: z.string().nullable() })
        .parse(value)

      return {
        asset: this.parse(row),
        last: row.to_month === null ? null : this.toLine(lineRow.parse(row)),
      }
    })
  }

  /** 事業年度に特例で一度に損金にした取得価額の合計。 */
  async smeUsage(year: Readonly<{ starts_on: string }>) {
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

    // 旧基準と重なる可能性がある版と、賦課期日に処分した版は自動で除外しない。
    const excludes = sql`json_extract(a.snapshot_json, '$.method') IN ('lump_sum', 'immediate')
       AND (json_extract(a.snapshot_json, '$.acquired_on') >= '1999-04-01'
           OR json_extract(a.snapshot_json, '$.acquisition_fiscal_year.starts_on') IS NOT NULL)
       AND NOT (json_extract(a.snapshot_json, '$.status') != 'in_service'
           AND json_extract(a.snapshot_json, '$.disposal.on') = ${date})`

    const batch2 = await this.c.env.DB.batch<Record<string, unknown>>([
      toD1Statement(
        this.c.env.DB,
        sql`SELECT a.snapshot_json AS snapshot_json FROM ${assets} a
          WHERE ${held} AND NOT (${excludes})
          ORDER BY json_extract(a.snapshot_json, '$.location.municipality'), a.record_id LIMIT ${limit}`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`SELECT json_extract(a.snapshot_json, '$.method') AS method, count(*) AS count FROM ${assets} a
          WHERE ${held} AND (${excludes})
          GROUP BY json_extract(a.snapshot_json, '$.method')`,
      ),
      ...this.c.var.revisions.access.guards,
    ])

    const listed = batch2[0]
    const counted = batch2[1]
    const row = z.object({ snapshot_json: z.string() })
    const count = z.object({ method: z.enum(["lump_sum", "immediate"]), count: z.number().int() })

    return {
      assets: (listed?.results ?? []).map((value) => this.parse(row.parse(value))),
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
    journal: ReturnType<FixedAssetJournal["disposal"]>,
    equipmentProof?: Readonly<{ id: string; revision: number; guard: D1PreparedStatement }> | null,
  ) {
    const prepared = journal ? await new JournalDrafts(this.c).prepare(journal, key) : null

    if (prepared instanceof ApplicationError) {
      return prepared
    }

    const equipment = asset.version.equipment

    const unassigned =
      equipment && asset.status === "in_service"
        ? [
            batchGuard(
              this.c.env.DB,
              sql`NOT EXISTS (SELECT 1 FROM ${assets} a
        WHERE json_extract(a.snapshot_json,'$.equipment.id')=${equipment.id}
          AND a.record_id<>${asset.id}
          AND json_extract(a.snapshot_json,'$.status')='in_service'
          AND ${latest})`,
            ),
          ]
        : []

    return this.c.var.revisions.save(storage, {
      command: this.toRow(asset),
      key,
      references: [
        ...(equipmentProof ? [equipmentProof.guard] : []),
        ...unassigned,
        ...(await this.openPeriod(asset)),
        ...this.smallAssetCap(asset),
        ...(prepared?.statements ?? []),
      ],
    })
  }

  private async openPeriod(asset: FixedAssetEntity) {
    if (asset.version.change.type !== "disposed" || !asset.version.disposal) {
      return []
    }

    const closure = await new ReadJournalDateClosure(this.c).execute({
      date: asset.version.disposal.on,
    })

    return [closure.guard]
  }

  private smallAssetCap(asset: FixedAssetEntity) {
    if (!asset.smeCap || !asset.version.disposal) {
      return []
    }

    return [
      new SmallAssetCapAdapter(this.c).requireWithin({
        fiscalYearStartsOn: asset.version.disposal.fiscal_year.starts_on,
        addingYen: asset.smeCap.addingYen,
        capYen: asset.smeCap.capYen,
      }),
    ]
  }

  private toLine(row: z.infer<typeof lineRow>) {
    return new DepreciationLineValue({
      from_month: row.from_month,
      to_month: row.to_month,
      fiscal_year: { starts_on: row.fiscal_starts_on, ends_on: row.fiscal_ends_on },
      amount_yen: row.amount_yen,
      accumulated_yen: row.accumulated_yen,
      fy_accumulated_before_yen: row.fy_accumulated_before_yen,
      revised_base_yen: row.revised_base_yen,
      elapsed_months: row.elapsed_months,
      book_after_yen: row.book_after_yen,
      cost_yen: row.cost_yen,
    })
  }

  /** 再送は保存した文字列で比べるので、項目の順を変えない。 */
  private toRow(asset: FixedAssetEntity) {
    return {
      name: asset.version.name,
      category: asset.version.category,
      acquired_on: asset.version.acquired_on,
      service_started_on: asset.version.service_started_on,
      acquisition_cost_yen: asset.version.acquisition_cost_yen,
      method: asset.version.method,
      useful_life_years: asset.version.useful_life_years,
      property_tax_class: asset.version.property_tax_class,
      organization_unit_id: asset.version.organization_unit_id,
      ...(asset.version.equipment ? { equipment: asset.version.equipment } : {}),
      location: asset.version.location,
      opening: asset.version.opening,
      acquisition_fiscal_year: asset.version.acquisition_fiscal_year,
      id: asset.version.id,
      expected_revision: asset.version.expected_revision,
      correction: asset.version.correction,
      disposal: asset.version.disposal,
      change: asset.version.change,
      reason: asset.version.reason,
      status: asset.status,
      pending: asset.pending,
      requested_by: asset.requestedBy,
      basis: asset.basis,
      rule_version: asset.ruleVersion,
      residual_yen: asset.residualYen,
      disposal_result: asset.disposalResult,
      ...(asset.version.non_core_lending === undefined
        ? {}
        : { non_core_lending: asset.version.non_core_lending }),
    }
  }

  private parse(row: Readonly<{ snapshot_json: string }>) {
    return this.restore(JSON.parse(row.snapshot_json))
  }

  private restore(value: unknown) {
    const row = rowSchema.parse(value)

    if (
      (row.disposal_result !== null) !== (row.change.type === "disposed") ||
      (row.change.type === "disposed" && row.status !== row.disposal?.kind)
    ) {
      throw new Error("inconsistent fixed asset")
    }

    return new FixedAssetEntity({
      version: new FixedAssetChangeValue({
        name: row.name,
        category: row.category,
        acquired_on: row.acquired_on,
        service_started_on: row.service_started_on,
        acquisition_cost_yen: row.acquisition_cost_yen,
        method: row.method,
        useful_life_years: row.useful_life_years,
        property_tax_class: row.property_tax_class,
        organization_unit_id: row.organization_unit_id,
        equipment: row.equipment,
        location: row.location,
        opening: row.opening,
        acquisition_fiscal_year: row.acquisition_fiscal_year,
        id: row.id,
        expected_revision: row.expected_revision,
        correction: row.correction,
        disposal: row.disposal,
        change: row.change,
        reason: row.reason,
        non_core_lending: row.non_core_lending,
      }),
      status: row.status,
      pending: row.pending,
      requestedBy: row.requested_by,
      basis: row.basis,
      ruleVersion: row.rule_version,
      residualYen: row.residual_yen,
      disposalResult: row.disposal_result && {
        catch_up:
          row.disposal_result.catch_up && new DepreciationLineValue(row.disposal_result.catch_up),
        accumulated_yen: row.disposal_result.accumulated_yen,
        book_value_yen: row.disposal_result.book_value_yen,
        gain_yen: row.disposal_result.gain_yen,
        loss_yen: row.disposal_result.loss_yen,
        journal_entry: row.disposal_result.journal_entry,
      },
      smeCap: null,
    })
  }
}

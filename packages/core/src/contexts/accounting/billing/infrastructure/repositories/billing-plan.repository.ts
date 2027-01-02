import { HiddenProjectIdsSql } from "@open-base/core/work/project/interface/queries/hidden-project-ids-sql"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { isLatestCatalogRevision } from "@open-base/core/lib/d1/is-latest-catalog-revision"
import { alias } from "drizzle-orm/sqlite-core"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { z } from "zod"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { and, sql, type SQL } from "drizzle-orm"
import { billingPlanRevisions as plans } from "@open-base/core/database/schema/accounting/billing"
import { BillingPlanChangeValue } from "@open-base/core/accounting/billing/domain/values/billing-plan-change.value"
import { BillingPlanEntity } from "@open-base/core/accounting/billing/domain/entities/billing-plan.entity"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"
import { prepareRevision } from "@open-base/core/lib/d1/prepare-revision"
import { omitKeys } from "@open-base/core/lib/utils"

/** 保存した一つの版。`expected_revision` は一つ前の版の番号を表す。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  name: z.string(),
  basis: z
    .strictObject({ type: z.enum(["order", "project", "contract"]), id: z.string() })
    .nullable(),
  counterparty: z.strictObject({ id: z.string(), revision: z.number(), name: z.string() }),
  currency: z.string(),
  price_basis: z.enum(["exclusive", "inclusive"]),
  total_minor: z.number(),
  lines: z.array(
    z.strictObject({
      number: z.number(),
      billing_on: z.string().nullable(),
      due_on: z.string().nullable(),
      amount_minor: z.number(),
      status: z.enum(["planned", "billed", "cancelled"]),
      billed_on: z.string().nullable(),
      reference: z.string().nullable(),
      invoice_id: z.uuid().optional(),
    }),
  ),
  change: z.strictObject({ type: z.enum(["planned", "revised", "billed", "reopened"]) }),
  reason: z.string(),
})

const storage = { table: plans, target: "billing_plan" }

type BillingPlanQuery = CatalogQuery &
  Readonly<{
    counterparty_id?: string
    /** 元の受注、案件、契約の識別子。 */
    basis_id?: string
    /** この日までに請求する、請求前の回がある予定だけを返す。 */
    billing_by?: string
  }>

export class BillingPlanRepository {
  constructor(private readonly c: Context) {}

  /** 元の案件を見せられないときは、識別子や名前を含む予定も検索、再送、更新の対象から外す。 */
  private get hidden() {
    return new HiddenProjectIdsSql().execute({
      employeeId: this.c.var.revisions.access.employeeId ?? null,
    })
  }

  private visible(snapshot: SQL) {
    return sql`(json_extract(${snapshot}, '$.basis.type') IS NOT 'project' OR json_extract(${snapshot}, '$.basis.id') NOT IN (${this.hidden}))`
  }

  private projectGuards(plan: BillingPlanEntity) {
    const basis = plan.version.basis

    return basis?.type === "project"
      ? [batchGuard(this.c.env.DB, sql`${basis.id} NOT IN (${this.hidden})`)]
      : []
  }

  /**
   * 請求の予定の版を識別子の順に一覧する。検索語は予定の名前と相手の名前の一部に一致させる。請求済みの額、まだ割り振っていない額、
   * 全部を請求し終えたかを計算して付ける。読んだ識別子と版だけを監査に残し、額、名前、検索語は残さない。
   */
  async list(query: BillingPlanQuery) {
    const rows = await this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(${this.at("$.counterparty.name")}), lower(${search})) > 0`,
        scope: and(
          this.visible(sql`current.snapshot_json`),
          query.counterparty_id === undefined
            ? undefined
            : sql`${this.at("$.counterparty.id")} = ${query.counterparty_id}`,
          query.basis_id === undefined
            ? undefined
            : sql`current.record_id IN (SELECT record_id FROM ${plans}
                WHERE revision = 1 AND json_extract(snapshot_json, '$.basis.id') = ${query.basis_id})`,
          query.billing_by === undefined
            ? undefined
            : sql`EXISTS (SELECT 1 FROM json_each(current.snapshot_json, '$.lines') line
                WHERE json_extract(line.value, '$.status') = 'planned'
                  AND json_extract(line.value, '$.billing_on') <= ${query.billing_by})`,
        ),
      },
      query,
    )

    return rows.map((row) => {
      const plan = this.toEntity({
        ...omitKeys(row, [
          "record_id",
          "revision",
          "actor_account_id",
          "recorded_at",
          "request_id",
        ]),
        expected_revision: row.revision - 1,
      })

      return {
        ...row,
        billed_minor: plan.billedMinor,
        unscheduled_minor: plan.unscheduledMinor,
        fully_billed: plan.isFullyBilled,
      }
    })
  }

  /** 予定ごとにまとめず、未請求の回を請求日順にページ分けする。日付未定は末尾。 */
  async unbilled(query: BillingPlanQuery) {
    const current = alias(plans, "current")
    const date = sql`json_extract(line.value,'$.billing_on')`

    const filter = and(
      isLatestCatalogRevision(storage, current),
      this.visible(sql`current.snapshot_json`),
      sql`json_extract(line.value,'$.status')='planned'`,
      query.id ? sql`current.record_id=${query.id}` : undefined,
      query.search
        ? sql`(instr(lower(${this.at("$.name")}),lower(${query.search}))>0 OR instr(lower(${this.at("$.counterparty.name")}),lower(${query.search}))>0)`
        : undefined,
      query.basis_id ? sql`${this.at("$.basis.id")}=${query.basis_id}` : undefined,
      query.counterparty_id
        ? sql`${this.at("$.counterparty.id")}=${query.counterparty_id}`
        : undefined,
      query.billing_by ? sql`${date}<=${query.billing_by}` : undefined,
    )

    const batch = await this.c.env.DB.batch<{
      id: string
      revision: number
      snapshot: string
      line: string
    }>([
      toD1Statement(
        this.c.env.DB,
        sql`SELECT current.record_id AS id,current.revision,current.snapshot_json AS snapshot,line.value AS line
        FROM ${plans} current,json_each(current.snapshot_json,'$.lines') line WHERE ${filter}
        ORDER BY ${date} IS NULL,${date},current.record_id,json_extract(line.value,'$.number')
        LIMIT ${query.limit} OFFSET ${query.offset}`,
      ),
      ...this.c.var.revisions.access.guards,
    ])

    const rows = batch[0]?.results ?? []
    const versions = new Map(rows.map((row) => [row.id, row.revision]))

    if (versions.size) {
      await this.c.var.revisions.access.disclose(
        storage.target,
        [...versions].map((pair) => ({ id: pair[0], revision: pair[1] })),
      )
    }

    return rows.map((row) => {
      const plan = rowSchema.parse(JSON.parse(row.snapshot))
      const line = rowSchema.shape.lines.element.parse(JSON.parse(row.line))

      return {
        id: row.id,
        revision: row.revision,
        name: plan.name,
        counterparty: plan.counterparty,
        basis: plan.basis,
        currency: plan.currency,
        price_basis: plan.price_basis,
        ...line,
        billing_plan: { id: row.id, revision: row.revision, line: line.number },
      }
    })
  }

  /** 同じ冪等キーで記録した版と、最新の版を読む。 */
  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(plans, {
      id,
      key,
      compare: "latest",
      owner: this.visible(sql`${plans.snapshotJson}`),
    })

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      latest: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  /** 同じ元の記録の予定がもう有るか。元の記録は最初の版から変えないので、最初の版だけを見る。 */
  async isBasisTaken(plan: BillingPlanChangeValue) {
    return (
      plan.basis !== null &&
      (await checkCondition(
        this.c.env.DB,
        sql`EXISTS (SELECT 1 FROM ${plans}
          WHERE revision = 1
            AND json_extract(snapshot_json, '$.basis.id') = ${plan.basis.id}
            AND json_extract(snapshot_json, '$.basis.type') = ${plan.basis.type})`,
      ))
    )
  }

  save(plan: BillingPlanEntity, key: string) {
    return this.c.var.revisions.save(storage, {
      command: this.toRow(plan),
      key,
      references: this.projectGuards(plan),
    })
  }

  /** 請求書の版と同じバッチに並べる。 */
  prepare(plan: BillingPlanEntity, key: string) {
    const prepared = prepareRevision(this.c.env.DB, this.c.var.revisions.access, {
      destination: storage,
      command: this.toRow(plan),
      key,
    })

    return [...this.projectGuards(plan), prepared.insert, ...prepared.audit]
  }

  /** 版の一つの項目。項目の場所は、束縛した値で渡すと索引が使われないので、文に直に書く。 */
  private at(path: string): SQL {
    return sql`json_extract(current.snapshot_json, ${sql.raw(`'${path}'`)})`
  }

  private toRow(plan: BillingPlanEntity): z.infer<typeof rowSchema> {
    return {
      id: plan.id,
      expected_revision: plan.version.expected_revision,
      name: plan.version.name,
      basis: plan.version.basis,
      counterparty: plan.version.counterparty,
      currency: plan.version.currency,
      price_basis: plan.version.price_basis,
      total_minor: plan.version.total_minor,
      lines: plan.version.lines,
      change: plan.version.change,
      reason: plan.version.reason,
    }
  }

  private restore(row: Readonly<{ snapshot_json: string }>) {
    return this.toEntity(rowSchema.parse(JSON.parse(row.snapshot_json)))
  }

  private toEntity(row: z.infer<typeof rowSchema>) {
    return new BillingPlanEntity({ version: new BillingPlanChangeValue(row) })
  }
}

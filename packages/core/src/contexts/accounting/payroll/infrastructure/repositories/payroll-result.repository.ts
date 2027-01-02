import { z } from "zod"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { and, sql, type SQL } from "drizzle-orm"
import { payrollResultRevisions as results } from "@open-base/core/database/schema/accounting/payroll"
import { PayrollResultChangeValue } from "@open-base/core/accounting/payroll/domain/values/payroll-result-change.value"
import { PayrollResultEntity } from "@open-base/core/accounting/payroll/domain/entities/payroll-result.entity"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"
import { isLatestCatalogRevision } from "@open-base/core/lib/d1/is-latest-catalog-revision"
import { alias } from "drizzle-orm/sqlite-core"

const items = z.array(z.strictObject({ name: z.string(), amount_yen: z.number() }))

/** 保存した一つの版。`expected_revision` は一つ前の版の番号を表す。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  employee_id: z.string(),
  kind: z.enum(["salary", "bonus", "other"]),
  period: z.strictObject({ starts_on: z.string(), ends_on: z.string() }),
  paid_on: z.string(),
  source: z.strictObject({ name: z.string(), reference: z.string().nullable() }),
  attendance: z
    .strictObject({
      work_days_hundredths: z.number(),
      work_minutes: z.number(),
      overtime_minutes: z.number(),
      holiday_minutes: z.number(),
      night_minutes: z.number(),
    })
    .nullable(),
  earnings: items,
  deductions: items,
  employer_costs: items,
  gross_yen: z.number(),
  deductions_yen: z.number(),
  net_yen: z.number(),
  status: z.enum(["recorded", "voided"]),
  reason: z.string(),
})

const storage = { table: results, target: "payroll_result" }

/** 一覧の文が版の表に付ける別名。 */
const current = alias(results, "current")

type PayrollResultQuery = CatalogQuery &
  Readonly<{
    /** 従業員。全ての結果を読めない人には、入口がその人自身を渡す。 */
    employee_id?: string
    /** 支給日の範囲。両端を含む。 */
    paid_from?: string
    paid_to?: string
    status?: "recorded" | "voided"
  }>

export class PayrollResultRepository {
  constructor(private readonly c: Context) {}

  /** 結果の版を識別子の順に一覧する。検索語は計算した仕組みの番号に一致させる。読んだ識別子と版だけを監査に残す。 */
  list(query: PayrollResultQuery) {
    const filter = (value: string | undefined, condition: (value: string) => SQL) =>
      value === undefined ? undefined : condition(value)

    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: (search) => sql`${this.at("$.source.reference")} = ${search}`,
        scope: and(
          filter(query.employee_id, (value) => sql`${this.at("$.employee_id")} = ${value}`),
          filter(query.paid_from, (value) => sql`${this.at("$.paid_on")} >= ${value}`),
          filter(query.paid_to, (value) => sql`${this.at("$.paid_on")} <= ${value}`),
          filter(query.status, (value) => sql`${this.at("$.status")} = ${value}`),
        ),
      },
      query,
    )
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(results, { id, key, compare: "latest" })

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      latest: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  /** 同じ従業員の、同じ種類、期間、支給日の、取り消していない別の結果があるか。 */
  isPaymentTaken(result: PayrollResultChangeValue) {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${results} current
        WHERE ${this.at("$.employee_id")} = ${result.employee_id}
          AND current.record_id != ${result.id}
          AND ${this.at("$.kind")} = ${result.kind}
          AND ${this.at("$.period.starts_on")} = ${result.period.starts_on}
          AND ${this.at("$.period.ends_on")} = ${result.period.ends_on}
          AND ${this.at("$.paid_on")} = ${result.paid_on}
          AND ${this.at("$.status")} = 'recorded'
          AND ${isLatestCatalogRevision(storage, current)})`,
    )
  }

  save(result: PayrollResultEntity, key: string) {
    return this.c.var.revisions.save(storage, { command: this.toRow(result), key })
  }

  /** 版の一つの項目。項目の場所は、束縛した値で渡すと索引が使われないので、文に直に書く。 */
  private at(path: string): SQL {
    return sql`json_extract(current.snapshot_json, ${sql.raw(`'${path}'`)})`
  }

  private toRow(result: PayrollResultEntity): z.infer<typeof rowSchema> {
    return {
      id: result.version.id,
      expected_revision: result.version.expected_revision,
      employee_id: result.version.employee_id,
      kind: result.version.kind,
      period: result.version.period,
      paid_on: result.version.paid_on,
      source: result.version.source,
      attendance: result.version.attendance,
      earnings: result.version.earnings,
      deductions: result.version.deductions,
      employer_costs: result.version.employer_costs,
      gross_yen: result.version.gross_yen,
      deductions_yen: result.version.deductions_yen,
      net_yen: result.version.net_yen,
      status: result.version.status,
      reason: result.version.reason,
    }
  }

  private restore(row: Readonly<{ snapshot_json: string }>) {
    return new PayrollResultEntity({
      version: new PayrollResultChangeValue(rowSchema.parse(JSON.parse(row.snapshot_json))),
    })
  }
}

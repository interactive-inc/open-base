import { z } from "zod"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { and, sql, type SQL } from "drizzle-orm"
import { alias } from "drizzle-orm/sqlite-core"
import { creditLimitRevisions as limits } from "@open-base/core/database/schema/external/credit-limit"
import { CreditLimitChangeValue } from "@open-base/core/external/credit-limit/domain/values/credit-limit-change.value"
import { CreditLimitEntity } from "@open-base/core/external/credit-limit/domain/entities/credit-limit.entity"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"
import { isLatestCatalogRevision } from "@open-base/core/lib/d1/is-latest-catalog-revision"
import { omitKeys } from "@open-base/core/lib/utils"

/** 保存した一つの版。`expected_revision` は一つ前の版の番号を表す。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  counterparty_id: z.string(),
  counterparty_revision: z.number(),
  counterparty_name: z.string(),
  currency: z.string(),
  limit_minor: z.number(),
  effective_on: z.string(),
  review_on: z.string().nullable(),
  basis: z.string(),
  status: z.enum(["requested", "approved", "withdrawn"]),
  application_number: z.number().nullable(),
  reason: z.string(),
  requested_by: z.string(),
})

const storage = { table: limits, target: "credit_limit" }

/** 一覧の文が版の表に付ける別名。 */
const current = alias(limits, "current")

type CreditLimitQuery = CatalogQuery &
  Readonly<{
    counterparty_id?: string
    status?: z.infer<typeof rowSchema>["status"]
    /** 申請した人。全ての申請を読めない人には、入口がその人自身を渡す。 */
    requested_by?: string
    review?: { on: string; by: string }
  }>

export class CreditLimitRepository {
  constructor(private readonly c: Context) {}

  /**
   * 限度額の版を識別子の順に一覧する。検索語は取引先の名前の一部に一致させる。申請の版には、承認に回す本文を付ける。読んだ
   * 識別子と版だけを監査に残し、額、取引先の名前、検索語は残さない。
   */
  async list(query: CreditLimitQuery) {
    const rows = await this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(${this.at("$.counterparty_name")}), lower(${search})) > 0`,
        order: query.review ? this.at("$.review_on") : undefined,
        scope: and(
          query.review ? sql`current.record_id IN (${this.due(query.review)})` : undefined,
          query.counterparty_id === undefined
            ? undefined
            : sql`${this.at("$.counterparty_id")} = ${query.counterparty_id}`,
          query.status === undefined ? undefined : sql`${this.at("$.status")} = ${query.status}`,
          query.requested_by === undefined
            ? undefined
            : sql`${this.at("$.requested_by")} = ${query.requested_by}`,
        ),
      },
      query,
    )

    return rows.map((row) => ({
      ...row,
      approval_payload: this.toEntity({
        ...omitKeys(row, [
          "record_id",
          "revision",
          "actor_account_id",
          "recorded_at",
          "request_id",
        ]),
        expected_revision: row.revision - 1,
      }).approvalPayload,
    }))
  }

  /** 通知の重複防止に用いる決定の識別子だけを返す。相手や金額は扱わない。 */
  async dueIds(period: Readonly<{ on: string; by: string }>) {
    const result = await toD1Statement(this.c.env.DB, this.due(period)).all<{ record_id: string }>()

    return result.results.map((row) => row.record_id)
  }

  /** 見直し期日で絞る前に取引先・通貨ごとに現決定を選ぶ。次の決定の発効前は元の額が続く。 */
  private due(period: Readonly<{ on: string; by: string }>) {
    return sql`SELECT record_id FROM (
      SELECT record_id,json_extract(snapshot_json,'$.review_on') AS review_on,
        row_number() OVER (PARTITION BY json_extract(snapshot_json,'$.counterparty_id'),json_extract(snapshot_json,'$.currency')
          ORDER BY json_extract(snapshot_json,'$.effective_on') DESC, recorded_at DESC, record_id DESC) AS place
      FROM ${limits}
      WHERE json_extract(snapshot_json,'$.status')='approved' AND json_extract(snapshot_json,'$.effective_on')<=${period.on}
    ) WHERE place=1 AND review_on<=${period.by}`
  }

  /** 同じ冪等キーで記録した版と、最新の版と、最新の版を記録した時刻を読む。 */
  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(limits, { id, key, compare: "latest" })

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      latest: loaded.current ? this.restore(loaded.current) : null,
      recordedAt: loaded.current?.recorded_at ?? null,
    }
  }

  /** 同じ取引先と通貨の、まだ決まっていない別の申請があるか。 */
  hasPending(limit: CreditLimitChangeValue) {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${limits} current
        WHERE ${this.at("$.counterparty_id")} = ${limit.counterparty_id}
          AND current.record_id != ${limit.id}
          AND ${isLatestCatalogRevision(storage, current)}
          AND ${this.at("$.status")} = 'requested'
          AND ${this.at("$.currency")} = ${limit.currency})`,
    )
  }

  save(limit: CreditLimitEntity, key: string) {
    return this.c.var.revisions.save(storage, { command: this.toRow(limit), key })
  }

  /** 版の一つの項目。項目の場所は、束縛した値で渡すと索引が使われないので、文に直に書く。 */
  private at(path: string): SQL {
    return sql`json_extract(current.snapshot_json, ${sql.raw(`'${path}'`)})`
  }

  private toRow(limit: CreditLimitEntity): z.infer<typeof rowSchema> {
    return {
      id: limit.id,
      expected_revision: limit.version.expected_revision,
      ...limit.version.terms,
      status: limit.version.status,
      application_number: limit.version.application_number,
      reason: limit.version.reason,
      requested_by: limit.requestedBy,
    }
  }

  private restore(row: Readonly<{ snapshot_json: string }>) {
    return this.toEntity(rowSchema.parse(JSON.parse(row.snapshot_json)))
  }

  private toEntity(row: z.infer<typeof rowSchema>) {
    return new CreditLimitEntity({
      version: new CreditLimitChangeValue(omitKeys(row, ["requested_by"])),
      requestedBy: row.requested_by,
    })
  }
}

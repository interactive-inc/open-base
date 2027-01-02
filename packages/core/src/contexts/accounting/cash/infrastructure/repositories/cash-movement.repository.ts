import { z } from "zod"
import { and, sql, type SQL } from "drizzle-orm"
import { alias } from "drizzle-orm/sqlite-core"
import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  cashAccountRevisions as accounts,
  cashMovementRevisions as movements,
} from "@open-base/core/database/schema/accounting/cash"
import { CashMovementChangeValue } from "@open-base/core/accounting/cash/domain/values/cash-movement-change.value"
import { CashMovementEntity } from "@open-base/core/accounting/cash/domain/entities/cash-movement.entity"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"
import { isLatestCatalogRevision } from "@open-base/core/lib/d1/is-latest-catalog-revision"

/** 保存した一つの版。`expected_revision` は一つ前の版の番号を表す。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  account_id: z.string(),
  moved_on: z.string(),
  amount_minor: z.number(),
  description: z.string(),
  payment_request_id: z.string().nullable(),
  status: z.enum(["recorded", "voided"]),
  reason: z.string(),
})

const storage = { table: movements, target: "cash_movement" }

/** 一覧の文が版の表に付ける別名。 */
const current = alias(movements, "current")
const currentAccount = alias(accounts, "current_account")

type CashMovementQuery = CatalogQuery &
  Readonly<{
    account_id?: string
    payment_request_id?: string
    /** 動いた日の範囲。両端を含む。 */
    from?: string
    to?: string
    status?: "recorded" | "voided"
  }>

export class CashMovementRepository {
  constructor(private readonly c: Context) {}

  /** 入出金の版を識別子の順に一覧する。検索語は内容の一部に一致させる。読んだ識別子と版だけを監査に残す。 */
  list(query: CashMovementQuery) {
    const filter = (value: string | undefined, condition: (value: string) => SQL) =>
      value === undefined ? undefined : condition(value)

    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: (search) => sql`instr(lower(${this.at("$.description")}), lower(${search})) > 0`,
        scope: and(
          filter(query.account_id, (value) => sql`${this.at("$.account_id")} = ${value}`),
          filter(
            query.payment_request_id,
            (value) => sql`${this.at("$.payment_request_id")} = ${value}`,
          ),
          filter(query.from, (value) => sql`${this.at("$.moved_on")} >= ${value}`),
          filter(query.to, (value) => sql`${this.at("$.moved_on")} <= ${value}`),
          filter(query.status, (value) => sql`${this.at("$.status")} = ${value}`),
        ),
      },
      query,
    )
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(movements, { id, key, compare: "latest" })

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      latest: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  /** 同じ支払依頼のほかの出金と合わせて、承認した額に収まるか。 */
  isWithinApproved(movement: CashMovementChangeValue, approvedMinor: number) {
    return checkCondition(this.c.env.DB, this.withinApproved(movement, approvedMinor))
  }

  /**
   * 版を一つ足す。支払依頼の出金の合計が承認した額に収まり、最初の版では口座が使用中であることを、同じバッチで確かめる。
   * 支払依頼を指さなければ、`approvedMinor` に null を渡す。
   */
  save(movement: CashMovementEntity, key: string, approvedMinor: number | null) {
    return this.c.var.revisions.save(storage, {
      command: this.toRow(movement),
      key,
      references: [
        ...(approvedMinor === null
          ? []
          : [batchGuard(this.c.env.DB, this.withinApproved(movement.version, approvedMinor))]),
        ...(movement.version.expected_revision === 0
          ? [
              batchGuard(
                this.c.env.DB,
                sql`EXISTS (SELECT 1 FROM ${accounts} current_account
                  WHERE current_account.record_id = ${movement.version.account_id}
                    AND json_extract(current_account.snapshot_json, '$.status') = 'active'
                    AND ${isLatestCatalogRevision({ table: accounts }, currentAccount)})`,
              ),
            ]
          : []),
      ],
    })
  }

  private withinApproved(movement: CashMovementChangeValue, approvedMinor: number): SQL {
    return sql`(SELECT coalesce(sum(-${this.at("$.amount_minor")}), 0) FROM ${movements} current
      WHERE ${this.at("$.payment_request_id")} = ${movement.payment_request_id}
        AND current.record_id != ${movement.id}
        AND ${this.at("$.status")} = 'recorded'
        AND ${isLatestCatalogRevision(storage, current)}) + ${-movement.amount_minor} <= ${approvedMinor}`
  }

  /** 版の一つの項目。項目の場所は、束縛した値で渡すと索引が使われないので、文に直に書く。 */
  private at(path: string): SQL {
    return sql`json_extract(current.snapshot_json, ${sql.raw(`'${path}'`)})`
  }

  private toRow(movement: CashMovementEntity): z.infer<typeof rowSchema> {
    return {
      id: movement.version.id,
      expected_revision: movement.version.expected_revision,
      account_id: movement.version.account_id,
      moved_on: movement.version.moved_on,
      amount_minor: movement.version.amount_minor,
      description: movement.version.description,
      payment_request_id: movement.version.payment_request_id,
      status: movement.version.status,
      reason: movement.version.reason,
    }
  }

  private restore(row: Readonly<{ snapshot_json: string }>) {
    return new CashMovementEntity({
      version: new CashMovementChangeValue(rowSchema.parse(JSON.parse(row.snapshot_json))),
    })
  }
}

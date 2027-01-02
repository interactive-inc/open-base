import { z } from "zod"
import { and, sql, type SQL } from "drizzle-orm"
import { alias } from "drizzle-orm/sqlite-core"
import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  cashAccountRevisions as accounts,
  cashBalanceRevisions as balances,
} from "@open-base/core/database/schema/accounting/cash"
import { CashBalanceChangeValue } from "@open-base/core/accounting/cash/domain/values/cash-balance-change.value"
import { CashBalanceEntity } from "@open-base/core/accounting/cash/domain/entities/cash-balance.entity"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"
import { isLatestCatalogRevision } from "@open-base/core/lib/d1/is-latest-catalog-revision"
import { sourceVerificationSchema } from "@open-base/core/lib/validation/source-verification.schema"

/** 保存した一つの版。`expected_revision` は一つ前の版の番号を表す。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  account_id: z.string(),
  balance_on: z.string(),
  amount_minor: z.number(),
  verification: sourceVerificationSchema,
  status: z.enum(["recorded", "voided"]),
  reason: z.string(),
})

const storage = { table: balances, target: "cash_balance" }

/** 一覧の文が版の表に付ける別名。 */
const current = alias(balances, "current")
const currentAccount = alias(accounts, "current_account")

type CashBalanceQuery = CatalogQuery &
  Readonly<{
    account_id?: string
    /** 残高の日の範囲。両端を含む。 */
    from?: string
    to?: string
    status?: "recorded" | "voided"
  }>

export class CashBalanceRepository {
  constructor(private readonly c: Context) {}

  /** 残高の版を識別子の順に一覧する。読んだ識別子と版だけを監査に残す。 */
  list(query: CashBalanceQuery) {
    const filter = (value: string | undefined, condition: (value: string) => SQL) =>
      value === undefined ? undefined : condition(value)

    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: (search) => sql`${this.at("$.account_id")} = ${search}`,
        scope: and(
          filter(query.account_id, (value) => sql`${this.at("$.account_id")} = ${value}`),
          filter(query.from, (value) => sql`${this.at("$.balance_on")} >= ${value}`),
          filter(query.to, (value) => sql`${this.at("$.balance_on")} <= ${value}`),
          filter(query.status, (value) => sql`${this.at("$.status")} = ${value}`),
        ),
      },
      query,
    )
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(balances, { id, key, compare: "latest" })

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      latest: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  /** 同じ口座の同じ日の、取り消していない別の残高があるか。 */
  isDayTaken(balance: CashBalanceChangeValue) {
    return checkCondition(this.c.env.DB, this.dayTaken(balance))
  }

  /** 版を一つ足す。同じ口座の同じ日の残高が一つだけで、最初の版では口座が使用中であることを、同じバッチで確かめる。 */
  save(balance: CashBalanceEntity, key: string) {
    return this.c.var.revisions.save(storage, {
      command: this.toRow(balance),
      key,
      references: [
        ...(balance.version.status === "recorded"
          ? [batchGuard(this.c.env.DB, sql`NOT ${this.dayTaken(balance.version)}`)]
          : []),
        ...(balance.version.expected_revision === 0
          ? [
              batchGuard(
                this.c.env.DB,
                sql`EXISTS (SELECT 1 FROM ${accounts} current_account
                  WHERE current_account.record_id = ${balance.version.account_id}
                    AND json_extract(current_account.snapshot_json, '$.status') = 'active'
                    AND ${isLatestCatalogRevision({ table: accounts }, currentAccount)})`,
              ),
            ]
          : []),
      ],
    })
  }

  private dayTaken(balance: CashBalanceChangeValue): SQL {
    return sql`EXISTS (SELECT 1 FROM ${balances} current
      WHERE ${this.at("$.account_id")} = ${balance.account_id}
        AND ${this.at("$.balance_on")} = ${balance.balance_on}
        AND current.record_id != ${balance.id}
        AND ${this.at("$.status")} = 'recorded'
        AND ${isLatestCatalogRevision(storage, current)})`
  }

  /** 版の一つの項目。項目の場所は、束縛した値で渡すと索引が使われないので、文に直に書く。 */
  private at(path: string): SQL {
    return sql`json_extract(current.snapshot_json, ${sql.raw(`'${path}'`)})`
  }

  private toRow(balance: CashBalanceEntity): z.infer<typeof rowSchema> {
    return {
      id: balance.version.id,
      expected_revision: balance.version.expected_revision,
      account_id: balance.version.account_id,
      balance_on: balance.version.balance_on,
      amount_minor: balance.version.amount_minor,
      verification: balance.version.verification,
      status: balance.version.status,
      reason: balance.version.reason,
    }
  }

  private restore(row: Readonly<{ snapshot_json: string }>) {
    return new CashBalanceEntity({
      version: new CashBalanceChangeValue(rowSchema.parse(JSON.parse(row.snapshot_json))),
    })
  }
}

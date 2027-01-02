import { sql } from "drizzle-orm"
import { z } from "zod"
import { ForecastCashService } from "@open-base/core/accounting/cash/domain/services/forecast-cash.service"
import {
  cashAccountRevisions as accounts,
  cashBalanceRevisions as balances,
  cashMovementRevisions as movements,
} from "@open-base/core/database/schema/accounting/cash"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const accountSchema = z.object({
  id: z.string(),
  revision: z.number(),
  name: z.string(),
  currency: z.string(),
  balance_id: z.string().nullable(),
  balance_revision: z.number().nullable(),
  balance_on: z.string().nullable(),
  balance_minor: z.number().nullable(),
})

const movementSchema = z.object({
  id: z.string(),
  revision: z.number(),
  account_id: z.string(),
  amount_minor: z.number(),
})

const paidSchema = z.object({ payment_request_id: z.string(), paid_minor: z.number() })

type Payables = readonly Readonly<{
  installments: readonly Readonly<{ due_on: string; amount_minor: number }>[]
  paid_minor: number
}>[]

type Props = Readonly<{
  /** 会社の今日の日付。 */
  today: string
  until: string
  currency: string
  /** 残りのある請求書を読む。読む権限が無いか、業務が無効なら null。 */
  readReceivables:
    | ((
        query: Readonly<{ dueThrough: string; currency: string }>,
      ) => Promise<readonly Readonly<{ due_on: string; outstanding_minor: number }>[]>)
    | null
  /** 払い終えていない、承認した支払依頼を読む。読む権限が無いか、業務が無効なら null。 */
  readPayables:
    | ((
        query: Readonly<{
          dueFrom: string
          dueThrough: string
          currency: string
          paid: ReadonlyMap<string, number>
        }>,
      ) => Promise<Payables>)
    | null
}>

/** 請求書の額は円だけなので、ほかの通貨の見通しには請求を数えない。 */
const receivableCurrency = "JPY"

/**
 * 使用中の口座の最後の残高に、その後の入出金と、期日の決まった請求と支払を足し引きした見通し。請求と支払依頼は別の境界が
 * 持つので、入口が読む手段を渡す。計算に使った口座、残高、入出金の識別子と版を監査に残す。
 */
export class ReadCashForecast {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const position = await this.position(props.today)

    const receivables =
      props.currency === receivableCurrency
        ? await props.readReceivables?.({ dueThrough: props.until, currency: props.currency })
        : []

    const payables = await props.readPayables?.({
      dueFrom: position.firstBalanceOn ?? props.today,
      dueThrough: props.until,
      currency: props.currency,
      paid: position.paid,
    })

    return new ForecastCashService().execute({
      today: props.today,
      until: props.until,
      currency: props.currency,
      accounts: position.accounts,
      receivables: props.readReceivables === null ? null : (receivables ?? null),
      payables: payables ?? null,
      payablesDueFrom: position.firstBalanceOn ?? props.today,
    })
  }

  /** 使用中の口座の最後の残高、その後の入出金、支払依頼ごとの払った額、最初に残高を確かめた日。 */
  private async position(today: string) {
    const latestBalance = sql`(SELECT b.rowid FROM ${balances} b
      WHERE json_extract(b.snapshot_json, '$.account_id') = current.record_id
        AND json_extract(b.snapshot_json, '$.balance_on') <= ${today}
        AND json_extract(b.snapshot_json, '$.status') = 'recorded'
        AND b.revision = (SELECT max(revision) FROM ${balances} WHERE record_id = b.record_id)
      ORDER BY json_extract(b.snapshot_json, '$.balance_on') DESC LIMIT 1)`

    const active = sql`json_extract(current.snapshot_json, '$.status') = 'active'
      AND current.revision = (SELECT max(revision) FROM ${accounts} WHERE record_id = current.record_id)`

    const batch = await this.c.env.DB.batch([
      toD1Statement(
        this.c.env.DB,
        sql`SELECT current.record_id AS id, current.revision,
            json_extract(current.snapshot_json, '$.name') AS name,
            json_extract(current.snapshot_json, '$.currency') AS currency,
            balance.record_id AS balance_id, balance.revision AS balance_revision,
            json_extract(balance.snapshot_json, '$.balance_on') AS balance_on,
            json_extract(balance.snapshot_json, '$.amount_minor') AS balance_minor
          FROM ${accounts} current LEFT JOIN ${balances} balance ON balance.rowid = ${latestBalance}
          WHERE ${active} ORDER BY name, id`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`SELECT moved.record_id AS id, moved.revision, current.record_id AS account_id,
            json_extract(moved.snapshot_json, '$.amount_minor') AS amount_minor
          FROM ${accounts} current JOIN ${balances} balance ON balance.rowid = ${latestBalance}
          JOIN ${movements} moved ON json_extract(moved.snapshot_json, '$.account_id') = current.record_id
            AND json_extract(moved.snapshot_json, '$.moved_on') > json_extract(balance.snapshot_json, '$.balance_on')
          WHERE ${active} AND json_extract(moved.snapshot_json, '$.status') = 'recorded'
            AND moved.revision = (SELECT max(revision) FROM ${movements} WHERE record_id = moved.record_id)`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`SELECT json_extract(moved.snapshot_json, '$.payment_request_id') AS payment_request_id,
            sum(-json_extract(moved.snapshot_json, '$.amount_minor')) AS paid_minor
          FROM ${movements} moved
          WHERE json_extract(moved.snapshot_json, '$.payment_request_id') IS NOT NULL
            AND json_extract(moved.snapshot_json, '$.status') = 'recorded'
            AND moved.revision = (SELECT max(revision) FROM ${movements} WHERE record_id = moved.record_id)
          GROUP BY 1`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`SELECT min(json_extract(b.snapshot_json, '$.balance_on')) AS first_on FROM ${balances} b
          WHERE json_extract(b.snapshot_json, '$.status') = 'recorded'
            AND b.revision = (SELECT max(revision) FROM ${balances} WHERE record_id = b.record_id)`,
      ),
      ...this.c.var.revisions.access.guards,
    ])

    const rows = (batch[0]?.results ?? []).map((row) => accountSchema.parse(row))
    const moved = (batch[1]?.results ?? []).map((row) => movementSchema.parse(row))
    const paid = (batch[2]?.results ?? []).map((row) => paidSchema.parse(row))
    const first = z.object({ first_on: z.string().nullable() }).parse(batch[3]?.results[0])

    const read = rows.map((row) => ({
      id: row.id,
      revision: row.revision,
      name: row.name,
      currency: row.currency,
      balance:
        row.balance_id !== null &&
        row.balance_revision !== null &&
        row.balance_on !== null &&
        row.balance_minor !== null
          ? {
              id: row.balance_id,
              revision: row.balance_revision,
              balance_on: row.balance_on,
              amount_minor: row.balance_minor,
            }
          : null,
      moved_minor: moved
        .filter((movement) => movement.account_id === row.id)
        .reduce((sum, movement) => sum + movement.amount_minor, 0),
    }))

    await this.c.var.revisions.access.disclose(
      "cash_account",
      read.map((record) => this.pointer(record)),
    )

    await this.c.var.revisions.access.disclose(
      "cash_balance",
      read.flatMap((account) => (account.balance ? [this.pointer(account.balance)] : [])),
    )

    await this.c.var.revisions.access.disclose(
      "cash_movement",
      moved.map((record) => this.pointer(record)),
    )

    return {
      accounts: read,
      paid: new Map(paid.map((row) => [row.payment_request_id, row.paid_minor])),
      firstBalanceOn: first.first_on,
    }
  }

  /** 監査に残す、記録の識別子と版だけ。額と名前は残さない。 */
  private pointer(record: Readonly<{ id: string; revision: number }>) {
    return { id: record.id, revision: record.revision }
  }
}

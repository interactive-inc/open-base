import { sql } from "drizzle-orm"
import { z } from "zod"
import { ReconcileCashService } from "@open-base/core/accounting/cash/domain/services/reconcile-cash.service"
import {
  cashBalanceRevisions as balances,
  cashMovementRevisions as movements,
} from "@open-base/core/database/schema/accounting/cash"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const balanceSchema = z.object({
  id: z.string(),
  revision: z.number(),
  balance_on: z.string(),
  amount_minor: z.number(),
})

const movementSchema = z.object({
  id: z.string(),
  revision: z.number(),
  moved_on: z.string(),
  amount_minor: z.number(),
})

type Props = Readonly<{
  accountId: string
  /** 比べる残高の日の範囲。両端を含む。 */
  from: string
  to: string
}>

/**
 * 一つの口座の、隣り合う残高の差を、間の入出金の合計と比べる。取り消した記録は数えない。数えた残高と入出金の識別子と版を監査に
 * 残す。
 */
export class ReadCashReconciliation {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const batch = await this.c.env.DB.batch([
      toD1Statement(
        this.c.env.DB,
        sql`SELECT current.record_id AS id, current.revision,
            json_extract(current.snapshot_json, '$.balance_on') AS balance_on,
            json_extract(current.snapshot_json, '$.amount_minor') AS amount_minor
          FROM ${balances} current
          WHERE json_extract(current.snapshot_json, '$.account_id') = ${props.accountId}
            AND json_extract(current.snapshot_json, '$.balance_on') BETWEEN ${props.from} AND ${props.to}
            AND json_extract(current.snapshot_json, '$.status') = 'recorded'
            AND current.revision = (SELECT max(revision) FROM ${balances} WHERE record_id = current.record_id)
          ORDER BY balance_on`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`SELECT current.record_id AS id, current.revision,
            json_extract(current.snapshot_json, '$.moved_on') AS moved_on,
            json_extract(current.snapshot_json, '$.amount_minor') AS amount_minor
          FROM ${movements} current
          WHERE json_extract(current.snapshot_json, '$.account_id') = ${props.accountId}
            AND json_extract(current.snapshot_json, '$.moved_on') BETWEEN ${props.from} AND ${props.to}
            AND json_extract(current.snapshot_json, '$.status') = 'recorded'
            AND current.revision = (SELECT max(revision) FROM ${movements} WHERE record_id = current.record_id)`,
      ),
      ...this.c.var.revisions.access.guards,
    ])

    const confirmed = (batch[0]?.results ?? []).map((row) => balanceSchema.parse(row))
    const moved = (batch[1]?.results ?? []).map((row) => movementSchema.parse(row))

    await this.c.var.revisions.access.disclose(
      "cash_balance",
      confirmed.map((record) => this.pointer(record)),
    )

    await this.c.var.revisions.access.disclose(
      "cash_movement",
      moved.map((record) => this.pointer(record)),
    )

    return new ReconcileCashService().execute({ balances: confirmed, movements: moved })
  }

  /** 監査に残す、記録の識別子と版だけ。額と名前は残さない。 */
  private pointer(record: Readonly<{ id: string; revision: number }>) {
    return { id: record.id, revision: record.revision }
  }
}

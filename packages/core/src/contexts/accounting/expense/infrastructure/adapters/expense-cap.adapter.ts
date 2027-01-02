import { UnavailableError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { expenseRevisions as expenses } from "@open-base/core/database/schema/accounting/expense"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type Target = Readonly<{ id: string; supplier: string; from: string; to: string }>

/** 年度内の対象仕入を支払日順、同日は初版の保存順に数える。訂正で順番は変えない。 */
export class ExpenseCapAdapter {
  constructor(private readonly c: Context) {}

  /** 初版の保存順を版に残す。同時に同じ順番になったときは初版の時刻とIDで並べる。 */
  async nextOrder(): Promise<number | UnavailableError> {
    const db = this.c.env.DB

    const result = await db.batch<{ ordinal: number }>([
      toD1Statement(db, sql`SELECT count(*)+1 AS ordinal FROM ${expenses} WHERE revision=1`),
      ...this.c.var.revisions.access.guards,
    ])

    return result[0]?.results[0]?.ordinal ?? new UnavailableError("expense_tax_period_unavailable")
  }

  /** 当時の累計に他の従業員の立替額が含まれ得る支払先。取消後の履歴も保護する。 */
  async restricted(owner: string | null, suppliers: readonly string[]) {
    const ids = new Set<string>()

    if (!owner || suppliers.length === 0) {
      return ids
    }

    const db = this.c.env.DB

    const result = await db.batch<{ id: string }>([
      toD1Statement(
        db,
        sql`SELECT DISTINCT json_extract(snapshot_json,'$.payee.counterparty.id') AS id
        FROM ${expenses} WHERE json_extract(snapshot_json,'$.claimant.account_id') != ${owner}
        AND json_extract(snapshot_json,'$.payee.counterparty.id') IN (SELECT value FROM json_each(${JSON.stringify(suppliers)}))`,
      ),
      ...this.c.var.revisions.access.guards,
    ])

    for (const row of result[0]?.results ?? []) {
      ids.add(row.id)
    }

    return ids
  }

  async totals(targets: readonly Target[]) {
    const totals = new Map<string, number>()

    if (targets.length === 0) {
      return totals
    }

    const db = this.c.env.DB
    const statement = toD1Statement(db, this.query(targets))

    const result = await db.batch<{ id: string; total: number }>([
      statement,
      ...this.c.var.revisions.access.guards,
    ])

    for (const row of result[0]?.results ?? []) {
      totals.set(row.id, row.total)
    }

    return totals
  }

  async prior(target: Target) {
    const total = (await this.totals([target])).get(target.id)

    if (total === undefined) {
      return new UnavailableError("expense_tax_period_unavailable")
    }

    return total
  }

  guard(target: Target, prior: number) {
    return batchGuard(this.c.env.DB, sql`(SELECT total FROM (${this.query([target])})) = ${prior}`)
  }

  /** 対象を一括で渡す。権限の範囲外にある他人の明細や識別子は取り出さない。 */
  private query(targets: readonly Target[]) {
    return sql`WITH targets AS (
      SELECT json_extract(value,'$.id') AS id, json_extract(value,'$.supplier') AS supplier,
        json_extract(value,'$.from') AS starts_on, json_extract(value,'$.to') AS spent_on
      FROM json_each(${JSON.stringify(targets)})
    )
    SELECT target.id, (
      SELECT coalesce(sum(json_extract(part.value,'$.total_minor')),0)
      FROM ${expenses} current
      JOIN ${expenses} initial ON initial.record_id=current.record_id AND initial.revision=1
      JOIN json_each(current.snapshot_json,'$.tax_result.groups') part
      WHERE json_extract(current.snapshot_json,'$.payee.counterparty.id')=target.supplier
        AND current.record_id!=target.id
        AND current.revision=(SELECT max(other.revision) FROM ${expenses} other WHERE other.record_id=current.record_id)
        AND json_extract(current.snapshot_json,'$.supplier.status')='unregistered'
        AND json_extract(current.snapshot_json,'$.status') NOT IN ('voided','discarded')
        AND json_extract(part.value,'$.kind')='taxable'
        AND json_extract(current.snapshot_json,'$.spent_on')>=target.starts_on
        AND (json_extract(current.snapshot_json,'$.spent_on'),coalesce(json_extract(initial.snapshot_json,'$.cap_order'),0),initial.recorded_at,current.record_id)
          < (target.spent_on,CASE WHEN first.record_id IS NULL THEN 9223372036854775807 ELSE coalesce(json_extract(first.snapshot_json,'$.cap_order'),0) END,first.recorded_at,target.id)
    ) AS total
    FROM targets target LEFT JOIN ${expenses} first ON first.record_id=target.id AND first.revision=1`
  }
}

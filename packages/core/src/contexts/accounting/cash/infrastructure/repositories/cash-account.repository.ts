import { z } from "zod"
import { sql } from "drizzle-orm"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { cashAccountRevisions as accounts } from "@open-base/core/database/schema/accounting/cash"
import { CashAccountChangeValue } from "@open-base/core/accounting/cash/domain/values/cash-account-change.value"
import { CashAccountEntity } from "@open-base/core/accounting/cash/domain/entities/cash-account.entity"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

/** 保存した一つの版。`expected_revision` は一つ前の版の番号を表す。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  name: z.string(),
  kind: z.enum(["ordinary", "checking", "savings", "cash", "other"]),
  bank: z.strictObject({ name: z.string(), branch_name: z.string().nullable() }).nullable(),
  number_last4: z.string().nullable(),
  currency: z.string(),
  status: z.enum(["active", "closed"]),
  reason: z.string(),
})

const storage = { table: accounts, target: "cash_account" }

type CashAccountQuery = CatalogQuery & Readonly<{ status?: "active" | "closed" }>

export class CashAccountRepository {
  constructor(private readonly c: Context) {}

  /** 口座の版を識別子の順に一覧する。検索語は名前の一部に一致させる。読んだ識別子と版だけを監査に残す。 */
  list(query: CashAccountQuery) {
    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(json_extract(current.snapshot_json, '$.name')), lower(${search})) > 0`,
        scope:
          query.status === undefined
            ? undefined
            : sql`json_extract(current.snapshot_json, '$.status') = ${query.status}`,
      },
      query,
    )
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(accounts, { id, key, compare: "latest" })

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      latest: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  /** 口座の最新の版。 */
  async find(id: string) {
    const row = await toD1Statement(
      this.c.env.DB,
      sql`SELECT snapshot_json FROM ${accounts} WHERE record_id = ${id} ORDER BY revision DESC LIMIT 1`,
    ).first<{ snapshot_json: string }>()

    return row ? this.restore(row) : null
  }

  save(account: CashAccountEntity, key: string) {
    return this.c.var.revisions.save(storage, { command: this.toRow(account), key })
  }

  private toRow(account: CashAccountEntity): z.infer<typeof rowSchema> {
    return {
      id: account.version.id,
      expected_revision: account.version.expected_revision,
      name: account.version.name,
      kind: account.version.kind,
      bank: account.version.bank,
      number_last4: account.version.number_last4,
      currency: account.version.currency,
      status: account.version.status,
      reason: account.version.reason,
    }
  }

  private restore(row: Readonly<{ snapshot_json: string }>) {
    return new CashAccountEntity({
      version: new CashAccountChangeValue(rowSchema.parse(JSON.parse(row.snapshot_json))),
    })
  }
}

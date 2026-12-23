import type { Context } from "@open-base/core/lib/database/execution-context"
import { and, eq, sql } from "drizzle-orm"
import { QueryBuilder, alias } from "drizzle-orm/sqlite-core"
import { journalAccountRevisions as accounts } from "@open-base/core/database/schema/accounting/journal"
import { AccountChangeValue } from "@open-base/core/accounting/journal/domain/values/account-change.value"
import { JournalAccountEntity } from "@open-base/core/accounting/journal/domain/entities/journal-account.entity"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { z } from "zod"

const storage = { table: accounts, target: "journal_account" }

/** 保存した版のJSONの形。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  code: z.string(),
  name: z.string(),
  category: z.enum(["asset", "liability", "equity", "revenue", "expense"]),
  valid_from: z.string(),
  valid_until: z.string().nullable(),
  sub_accounts: z.array(
    z.strictObject({
      code: z.string(),
      name: z.string(),
      valid_from: z.string(),
      valid_until: z.string().nullable(),
    }),
  ),
  status: z.enum(["active", "voided"]),
  change: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("registered") }),
    z.strictObject({ type: z.literal("updated") }),
    z.strictObject({ type: z.literal("voided") }),
  ]),
  reason: z.string(),
})

export class JournalAccountRepository {
  constructor(private readonly c: Context) {}

  /** 検索語は名称のほか、科目の番号に一致させる。読んだ版は監査に残す。 */
  list(query: CatalogQuery) {
    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: (search) => sql`json_extract(current.snapshot_json,'$.code')=${search}`,
      },
      query,
    )
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(accounts, {
      id,
      key,
      compare: "latest",
    })

    return {
      replay: loaded.replay ? this.parse(loaded.replay) : null,
      latest: loaded.current ? this.parse(loaded.current) : null,
    }
  }

  /**
   * 番号ごとの、取り消していない最新の版。仕訳の行の照合と番号の重複の確認に使い、利用者には返さない。
   * 番号の一覧は一つのJSONの値で渡すので、行の数によらず束縛は一つで済む。
   */
  async findActiveByCodes(codes: readonly string[]): Promise<JournalAccountEntity[]> {
    if (codes.length === 0) {
      return []
    }

    const latest = alias(accounts, "latest")

    const statement = toD1Statement(
      this.c.env.DB,
      new QueryBuilder()
        .select({ snapshot_json: accounts.snapshotJson })
        .from(accounts)
        .where(
          and(
            sql`json_extract(${accounts.snapshotJson}, '$.code') IN (SELECT value FROM json_each(${JSON.stringify([...new Set(codes)])}))`,
            eq(
              accounts.revision,
              new QueryBuilder()
                .select({ revision: sql<number>`max(${latest.revision})` })
                .from(latest)
                .where(eq(latest.recordId, accounts.recordId)),
            ),
            sql`json_extract(${accounts.snapshotJson}, '$.status') = 'active'`,
          ),
        ),
    )

    const result = (
      await this.c.env.DB.batch<{ snapshot_json: string }>([
        statement,
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    if (!result) {
      throw new Error("journal_account_read_unavailable")
    }

    return result.results.map((row) => this.parse(row))
  }

  save(account: JournalAccountEntity, key: string) {
    return this.c.var.revisions.save(storage, { command: this.toRow(account), key })
  }

  private toRow(account: JournalAccountEntity): z.infer<typeof rowSchema> {
    return {
      id: account.version.id,
      expected_revision: account.version.expected_revision,
      code: account.version.code,
      name: account.version.name,
      category: account.version.category,
      valid_from: account.version.valid_from,
      valid_until: account.version.valid_until,
      sub_accounts: account.version.sub_accounts,
      status: account.version.status,
      change: account.version.change,
      reason: account.version.reason,
    }
  }

  private parse(row: Readonly<{ snapshot_json: string }>) {
    return new JournalAccountEntity({
      version: new AccountChangeValue(rowSchema.parse(JSON.parse(row.snapshot_json))),
    })
  }
}

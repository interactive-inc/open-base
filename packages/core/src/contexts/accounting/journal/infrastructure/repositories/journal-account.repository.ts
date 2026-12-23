import type { Context } from "@open-base/core/lib/database/execution-context"
import { and, eq, sql } from "drizzle-orm"
import { QueryBuilder, alias } from "drizzle-orm/sqlite-core"
import { journalAccountRevisions as accounts } from "@open-base/core/database/schema/accounting/journal"
import { AccountChangeValue } from "@open-base/core/accounting/journal/domain/values/account-change.value"
import type {
  JournalAccountEntity,
  JournalAccountSnapshot,
} from "@open-base/core/accounting/journal/domain/entities/journal-account.entity"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { journalFieldRules } from "@open-base/core/accounting/journal/lib/journal-field-rules"
import { z } from "zod"

const subAccount = z
  .strictObject({
    code: journalFieldRules.codeSchema,
    name: journalFieldRules.textSchema,
    valid_from: journalFieldRules.dateSchema,
    valid_until: journalFieldRules.dateSchema.nullable(),
  })
  .refine(journalFieldRules.isValidPeriod, "sub account expires before it starts")

const change = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("registered") }),
  z.strictObject({ type: z.literal("updated") }),
  z.strictObject({ type: z.literal("voided") }),
])

/** 保存した勘定科目の版。 */
const snapshotSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: journalFieldRules.expectedRevisionSchema,
    code: journalFieldRules.codeSchema,
    name: journalFieldRules.textSchema,
    category: z.enum(["asset", "liability", "equity", "revenue", "expense"]),
    valid_from: journalFieldRules.dateSchema,
    valid_until: journalFieldRules.dateSchema.nullable(),
    sub_accounts: z.array(subAccount).max(500),
    status: z.enum(["active", "voided"]),
    change: change,
    reason: journalFieldRules.noteSchema,
  })
  .refine(AccountChangeValue.isConsistent, "inconsistent journal account")

const storage = { table: accounts, target: "journal_account" }
const parse = (row: { snapshot_json: string }) =>
  snapshotSchema.parse(JSON.parse(row.snapshot_json))

export class JournalAccountRepository {
  constructor(private readonly c: Context) {}

  /** 検索語は名称のほか、科目の番号に一致させる。読んだ版は監査に残す。 */
  list(query: CatalogQuery) {
    return this.c.var.revisions.read<JournalAccountSnapshot>(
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

    const replay = loaded.replay
    const current = loaded.current

    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
    }
  }

  /**
   * 番号ごとの、取り消していない最新の版。仕訳の行の照合と番号の重複の確認に使い、利用者には返さない。
   * 番号の一覧は一つのJSONの値で渡すので、行の数によらず束縛は一つで済む。
   */
  async findActiveByCodes(codes: readonly string[]): Promise<JournalAccountSnapshot[]> {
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

    return result.results.map(parse)
  }

  save(account: JournalAccountEntity, key: string) {
    return this.c.var.revisions.save(storage, {
      command: account.toSnapshot(),
      key,
    })
  }
}

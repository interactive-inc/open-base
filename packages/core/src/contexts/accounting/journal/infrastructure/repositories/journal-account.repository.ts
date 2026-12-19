import { and, eq, sql } from "drizzle-orm"
import { QueryBuilder, alias } from "drizzle-orm/sqlite-core"
import { journalAccountRevisions as accounts } from "@open-base/core/database/schema/accounting/journal/journals"
import { journalAccountCommandSchema } from "@open-base/core/accounting/journal/domain/account-command"
import type {
  JournalAccountEntity,
  JournalAccountSnapshot,
} from "@open-base/core/accounting/journal/domain/entities/journal-account.entity"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import type { CatalogStorageContext, CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: accounts, target: "journal_account" }
const parse = (row: { snapshot_json: string }) =>
  journalAccountCommandSchema.parse(JSON.parse(row.snapshot_json))

export class JournalAccountRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /** 検索語は名称のほか、科目の番号に一致させる。読んだ版は監査に残す。 */
  list(query: CatalogQuery) {
    return readCatalogRevisions<JournalAccountSnapshot>(
      this.c,
      {
        ...storage,
        predicate: (search) => sql`json_extract(current.snapshot_json,'$.code')=${search}`,
      },
      query,
    )
  }

  async load(id: string, key: string) {
    const { replay, current } = await loadCatalogRevision(this.c, accounts, {
      id,
      key,
      compare: "latest",
    })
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
    if (codes.length === 0) return []
    const latest = alias(accounts, "latest")
    const statement = toD1Statement(
      this.c.db,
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
    const [result] = await this.c.db.batch<{ snapshot_json: string }>([statement, ...this.c.guards])
    if (!result) throw new Error("journal_account_read_unavailable")
    return result.results.map(parse)
  }

  save(account: JournalAccountEntity, key: string) {
    return saveCatalogRevision(this.c, storage, { command: account.snapshot, key })
  }
}

import { eq, sql, type SQL } from "drizzle-orm"
import { QueryBuilder, alias, type SQLiteColumn } from "drizzle-orm/sqlite-core"
import type { CatalogStorage } from "@open-base/core/lib/d1/catalog-storage"

/**
 * 記録の識別子と版の組が、その記録の最新の版であるという条件。値には列か定数を渡す。`head` を持つ台帳は最新の版の表を
 * 主キーで引き、持たない台帳は版の最大を求める。
 */
export function isLatestCatalogRevision(
  storage: Pick<CatalogStorage, "table" | "head">,
  row: Readonly<{ recordId: SQLiteColumn | string; revision: SQLiteColumn | number }>,
): SQL {
  const { table, head } = storage
  if (head) {
    return sql`EXISTS ${new QueryBuilder()
      .select({ one: sql`1` })
      .from(head)
      .where(sql`${head.recordId} = ${row.recordId} AND ${head.revision} = ${row.revision}`)}`
  }
  const latest = alias(table, "catalog_latest")
  return sql`${row.revision} = (${new QueryBuilder()
    .select({ revision: sql<number>`max(${latest.revision})` })
    .from(latest)
    .where(eq(latest.recordId, row.recordId))})`
}

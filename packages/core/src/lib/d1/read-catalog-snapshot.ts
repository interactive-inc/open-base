import { and, eq } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import type {
  CatalogRevisionTable,
  CatalogStorageContext,
} from "@open-base/core/lib/d1/catalog-storage"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

/** 指定した版の記録を読む。版 0 はまだ記録が無いことを表す。 */
export async function readCatalogSnapshot<T>(
  context: CatalogStorageContext,
  table: CatalogRevisionTable,
  input: Readonly<{ id: string; revision: number }>,
  decode: (value: unknown) => T,
): Promise<T | null> {
  if (input.revision === 0) return null
  const statement = toD1Statement(
    context.db,
    new QueryBuilder()
      .select({ snapshot_json: table.snapshotJson })
      .from(table)
      .where(and(eq(table.recordId, input.id), eq(table.revision, input.revision))),
  )
  const [result] = await context.db.batch<{ snapshot_json: string }>([statement, ...context.guards])
  const row = result?.results[0]
  return row ? decode(JSON.parse(row.snapshot_json)) : null
}

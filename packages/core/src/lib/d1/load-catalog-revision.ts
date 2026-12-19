import { and, desc, eq, type SQL } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import type {
  CatalogRevisionTable,
  CatalogStorageContext,
} from "@open-base/core/lib/d1/catalog-storage"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type Row = Readonly<{ revision: number; snapshot_json: string; recorded_at: string }>

/**
 * 書込み前に、同じ冪等キーで記録した版と、比べる版を一度に読む。
 * 比べる版は最新（`latest`）か最初（`first`）を選ぶ。`owner` は読める記録を所有者で絞る。
 */
export async function loadCatalogRevision(
  context: CatalogStorageContext,
  table: CatalogRevisionTable,
  input: Readonly<{ id: string; key: string; compare: "latest" | "first"; owner?: SQL }>,
): Promise<Readonly<{ replay: Row | null; current: Row | null }>> {
  const { db, guards, accountId } = context
  const columns = {
    revision: table.revision,
    snapshot_json: table.snapshotJson,
    recorded_at: table.recordedAt,
  }
  const compared = new QueryBuilder().select(columns).from(table)
  const [replay, current] = await db.batch<Row>([
    toD1Statement(
      db,
      new QueryBuilder()
        .select(columns)
        .from(table)
        .where(
          and(
            eq(table.actorAccountId, accountId),
            eq(table.idempotencyKey, input.key),
            input.owner,
          ),
        ),
    ),
    toD1Statement(
      db,
      input.compare === "first"
        ? compared.where(and(eq(table.recordId, input.id), eq(table.revision, 1), input.owner))
        : compared
            .where(and(eq(table.recordId, input.id), input.owner))
            .orderBy(desc(table.revision))
            .limit(1),
    ),
    ...guards,
  ])
  return { replay: replay?.results[0] ?? null, current: current?.results[0] ?? null }
}

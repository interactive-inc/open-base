import { and, asc, desc, eq, or, sql, type SQL } from "drizzle-orm"
import { QueryBuilder, alias } from "drizzle-orm/sqlite-core"
import type {
  CatalogPredicate,
  CatalogQuery,
  CatalogStorage,
  CatalogStorageContext,
} from "@open-base/core/lib/d1/catalog-storage"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

/**
 * 台帳の版を一覧する。表には別名 `current` を付けるので、絞り込みは `current` で外側の行を参照できる。履歴を求めない
 * ときは最新の版だけを返し、`head` を持つ台帳は最新の版の表と記録の識別子と版で結び、持たない台帳は版の最大と比べる。
 */
export async function readCatalogRevisions<Record extends { expected_revision: number }>(
  context: CatalogStorageContext,
  source: CatalogStorage & { predicate: CatalogPredicate; scope?: SQL },
  query: CatalogQuery,
) {
  const current = alias(source.table, "current")
  const latest = alias(source.table, "latest")
  const conditions = [
    source.scope,
    query.id === undefined ? undefined : eq(current.recordId, query.id),
    query.search === undefined
      ? undefined
      : or(
          sql`instr(lower(json_extract(${current.snapshotJson}, '$.name')), lower(${query.search})) > 0`,
          source.predicate(query.search),
        ),
    query.history || source.head
      ? undefined
      : eq(
          current.revision,
          new QueryBuilder()
            .select({ revision: sql<number>`max(${latest.revision})` })
            .from(latest)
            .where(eq(latest.recordId, current.recordId)),
        ),
  ]
  const selected = new QueryBuilder()
    .select({
      record_id: current.recordId,
      revision: current.revision,
      snapshot_json: current.snapshotJson,
      actor_account_id: current.actorAccountId,
      recorded_at: current.recordedAt,
      request_id: current.requestId,
    })
    .from(current)
  const head = query.history ? undefined : source.head
  const statement = toD1Statement(
    context.db,
    (head
      ? selected.innerJoin(
          head,
          and(eq(head.recordId, current.recordId), eq(head.revision, current.revision)),
        )
      : selected
    )
      .where(and(...conditions))
      .orderBy(asc(current.recordId), desc(current.revision))
      .limit(query.limit)
      .offset(query.offset),
  )
  const [result] = await context.db.batch<{
    record_id: string
    revision: number
    snapshot_json: string
    actor_account_id: string
    recorded_at: string
    request_id: string
  }>([statement, ...context.guards])
  if (!result) throw new Error("catalog_read_unavailable")
  await context.disclose(
    source.target,
    result.results.map((row) => ({ id: row.record_id, revision: row.revision })),
  )
  return result.results.map(({ snapshot_json, ...metadata }) => {
    const { expected_revision: _, ...record } = JSON.parse(snapshot_json) as Record
    return { ...record, ...metadata }
  })
}

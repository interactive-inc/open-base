import { and, eq, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import type { CatalogStorage, CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

export async function saveCatalogRevision(
  context: CatalogStorageContext,
  destination: CatalogStorage,
  input: {
    command: { id: string; expected_revision: number }
    key: string
    references?: readonly D1PreparedStatement[]
    /**
     * 同じ冪等キーで先に保存した版が、この版と同じ内容かを決める。既定は保存した文字列の一致。暗号化した項目を持つ表は、
     * 暗号文がnonceで毎回変わるため、開いて比べる関数を渡す。
     */
    same?: (
      prior: Readonly<{ record_id: string; revision: number; snapshot_json: string }>,
    ) => Promise<boolean>
    /** 版を記録した後に同じバッチで流す文。足した版を指す記録に使う。 */
    after?: readonly D1PreparedStatement[]
  },
) {
  const { db, guards, accountId, requestId, now } = context
  const { table } = destination
  const { command, key } = input
  const snapshot = JSON.stringify(command)
  const revision = command.expected_revision + 1
  const audit = context.audit(destination.target, command.id, revision)
  const columns = [
    table.recordId,
    table.revision,
    table.actorAccountId,
    table.requestId,
    table.idempotencyKey,
    table.recordedAt,
    table.snapshotJson,
  ].map((column) => sql.identifier(column.name))
  const values = [command.id, revision, accountId, requestId, key, now.toISOString(), snapshot]
  const insert = toD1Statement(
    db,
    sql`INSERT INTO ${table} (${sql.join(columns, sql`, `)}) VALUES (${sql.join(
      values.map((value) => sql`${value}`),
      sql`, `,
    )})`,
  )
  try {
    await db.batch([
      ...guards,
      ...(input.references ?? []),
      insert,
      ...(input.after ?? []),
      ...audit,
    ])
    return { id: command.id, revision }
  } catch (error) {
    const replay = toD1Statement(
      db,
      new QueryBuilder()
        .select({
          record_id: table.recordId,
          revision: table.revision,
          snapshot_json: table.snapshotJson,
        })
        .from(table)
        .where(and(eq(table.actorAccountId, accountId), eq(table.idempotencyKey, key))),
    )
    const [result] = await db.batch<{ record_id: string; revision: number; snapshot_json: string }>(
      [replay, ...guards],
    )
    const prior = result?.results[0]
    if (prior)
      return (input.same ? await input.same(prior) : prior.snapshot_json === snapshot)
        ? { id: prior.record_id, revision: prior.revision }
        : "idempotency_key_reused"
    if (
      input.references?.length &&
      error instanceof Error &&
      /malformed JSON|integer overflow/i.test(error.message)
    )
      return "reference_unavailable"
    if (error instanceof Error && /constraint|catalog_revision_conflict/i.test(error.message))
      return "catalog_write_conflict"
    throw error
  }
}

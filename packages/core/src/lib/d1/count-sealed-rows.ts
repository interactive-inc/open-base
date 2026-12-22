import { getTableName, sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { type SealedRowsTarget, keyIdOf } from "@open-base/core/lib/d1/sealed-rows-target"

/** 鍵の識別子を使う行の数を表ごとに返す。鍵を一覧から外してよいかを、すべての表で0になったことで確かめる。 */
export async function countSealedRows(
  db: D1Database,
  targets: ReadonlyArray<SealedRowsTarget>,
  keyId: number,
) {
  const results = await db.batch<{ count: number }>(
    targets.map((target) =>
      toD1Statement(
        db,
        sql`SELECT count(*) AS count FROM ${target.table} WHERE ${keyIdOf(target)} = ${keyId}`,
      ),
    ),
  )
  return targets.map((target, index) => ({
    table: getTableName(target.table),
    rows: Number(results[index]?.results[0]?.count ?? 0),
  }))
}

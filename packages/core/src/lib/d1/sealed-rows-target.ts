import { sql } from "drizzle-orm"
import type { SQLiteColumn, SQLiteTable } from "drizzle-orm/sqlite-core"

/**
 * 封筒（`$.sealed`）を持つ表。`column` は封筒を入れたJSONの列、`id` と `revision` は暗号文を結び付けた行の識別子と版の
 * 列。版の列を持たない表は、結び付けた版の数を `revision` に置く。結び付け先の表の名前は表の名前そのもの。
 */
export type SealedRowsTarget = Readonly<{
  table: SQLiteTable
  column: SQLiteColumn
  id: SQLiteColumn
  revision: SQLiteColumn | number
}>

export const keyIdOf = (target: SealedRowsTarget) =>
  sql`json_extract(${target.column}, '$.sealed.kid')`

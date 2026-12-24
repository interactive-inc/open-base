import type { D1Connection } from "@open-base/core/lib/d1/d1-connection"
import type { SQL } from "drizzle-orm"
import { SQLiteSyncDialect } from "drizzle-orm/sqlite-core"

const dialect = new SQLiteSyncDialect()

type BuiltQuery = Readonly<{ toSQL(): { sql: string; params: unknown[] } }>

/**
 * Drizzle で組んだ問い合わせを D1 の文に変える。
 * 複数の context の文を一つの `db.batch` で原子的に実行するため、文は D1 の形でそろえる。
 * D1 は Drizzle の結果の写像を通らないので、`select` のキーは列の別名にならない。結果の行は表の列名で読む。
 */
export function toD1Statement(db: D1Connection, query: SQL | BuiltQuery): D1PreparedStatement {
  const { sql, params } = "toSQL" in query ? query.toSQL() : dialect.sqlToQuery(query)
  return db.prepare(sql).bind(...params)
}

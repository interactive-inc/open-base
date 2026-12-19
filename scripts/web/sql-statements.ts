import type { DatabaseSync } from "node:sqlite"
import { splitSqlStatements } from "@open-base/core/lib/database/split-sql-statements"

export function executeSql(database: DatabaseSync, sql: string, source: string): void {
  for (const statement of splitSqlStatements(sql)) {
    try {
      database.prepare(statement).run()
    } catch (cause) {
      throw new Error(`${source} failed near: ${statement.slice(0, 160)}`, { cause })
    }
  }
}

import type { DatabaseSync } from "node:sqlite"
import { splitSqlStatements } from "@open-base/core/lib/database/split-sql-statements"

/** 渡したSQLを一つのtransactionで流す。migrationの配備と同じで、外部キーの確認を終わりまで遅らせられる。 */
export function executeSql(database: DatabaseSync, sql: string, source: string): void {
  database.exec("BEGIN")
  for (const statement of splitSqlStatements(sql)) {
    try {
      database.prepare(statement).run()
    } catch (cause) {
      throw new Error(`${source} failed near: ${statement.slice(0, 160)}`, { cause })
    }
  }
  database.exec("COMMIT")
}

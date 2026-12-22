import type { DatabaseSync } from "node:sqlite"

export function inTransaction(database: DatabaseSync, execute: () => void): void {
  database.exec("BEGIN")
  try {
    execute()
    database.exec("COMMIT")
  } catch (error) {
    if (database.isTransaction) {
      database.exec("ROLLBACK")
    }
    throw error
  }
}

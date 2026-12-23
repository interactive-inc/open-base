import type { DatabaseSync } from "node:sqlite"

export function readColumnNames(database: DatabaseSync, table: string): string[] {
  return database
    .prepare("SELECT name FROM pragma_table_info(?) ORDER BY cid")
    .all(table)
    .map(({ name }) => {
      if (typeof name !== "string") {
        throw new Error("Invalid column name in " + table)
      }
      return name
    })
}

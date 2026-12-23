import { readColumnNames } from "@open-base/core/lib/database/schema.test-support"
import { openMigratedSqlite } from "@tests/system/start-local-d1.test-support"
import * as integrationTables from "@open-base/core/database/schema/system/integration/system-integration"
import { describe, expect, test } from "vitest"
import type { DatabaseSync } from "node:sqlite"
import { getTableConfig, SQLiteSyncDialect } from "drizzle-orm/sqlite-core"

const CONNECTOR_ID = "6f1c2a0e-5b7d-4c3a-9e21-8a4d0b6c7e15"

describe("System integration schema", () => {
  test("Drizzle宣言とcanonical DDLのtable・columnを一致させる", async () => {
    using database = await openMigratedSqlite()
    const tables = Object.values(integrationTables)
      .map((table) => getTableConfig(table))
      .sort((left, right) => left.name.localeCompare(right.name))

    expect(tables.map((table) => table.name)).toEqual(["system_connectors"])
    for (const table of tables) {
      const columns = readColumnNames(database, table.name).sort()
      expect(columns).toEqual(table.columns.map((column) => column.name).sort())
    }
    expect(database.prepare("PRAGMA foreign_key_check").all()).toEqual([])
  })

  test("connectorの主キーはUUIDだけを保存する", async () => {
    for (const invalid of [
      "connector:1",
      CONNECTOR_ID.toUpperCase(),
      "00000000-0000-0000-0000-000000000000",
      "ffffffff-ffff-ffff-ffff-ffffffffffff",
    ]) {
      using database = await openMigratedSqlite()
      expect(() => insertConnector(database, invalid)).toThrow("CHECK constraint failed")
    }

    using database = await openMigratedSqlite()
    insertConnector(database, CONNECTOR_ID)
    expect(database.prepare("SELECT id FROM system_connectors").all()).toEqual([
      { id: CONNECTOR_ID },
    ])
  })

  test("Drizzle宣言とcanonical DDLの主キーのUUID制約を一致させる", async () => {
    using database = await openMigratedSqlite()
    const dialect = new SQLiteSyncDialect()

    for (const table of Object.values(integrationTables).map((value) => getTableConfig(value))) {
      const declared = table.checks.find((check) => check.name === `${table.name}_id_uuid`)
      const ddl = database
        .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?")
        .get(table.name)

      expect(declared).toBeDefined()
      if (declared === undefined) {
        continue
      }
      expect(ddl?.sql).toContain(`CHECK (${dialect.sqlToQuery(declared.value).sql})`)
    }
  })
})

function insertConnector(database: DatabaseSync, id: string): void {
  database
    .prepare(
      `INSERT INTO system_connectors
         (id, key, name, direction, transport, status, revision, created_at, updated_at)
       VALUES (?, 'generic', 'Generic', 'bidirectional', 'api', 'active', 1, 1, 1)`,
    )
    .run(id)
}

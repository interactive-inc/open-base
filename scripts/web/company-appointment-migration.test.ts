import { DatabaseSync } from "node:sqlite"
import { readdirSync, readFileSync } from "node:fs"
import { resolve } from "node:path"
import { expect, test } from "vitest"

const MIGRATIONS_ROOT = resolve(import.meta.dirname, "../../packages/core/migrations")
const TARGET = "0073_company_appointment_periods.sql"
const organization = "ad4f6cb1-774b-43ae-950f-80e9bc67c66d"

function migrate(database: DatabaseSync, filter: (file: string) => boolean) {
  for (const file of readdirSync(MIGRATIONS_ROOT)
    .filter((name) => name.endsWith(".sql") && filter(name))
    .sort()) {
    database.exec(readFileSync(resolve(MIGRATIONS_ROOT, file), "utf8"))
  }
}

test("就任と構成員の行がある会社台帳へ当てても行を変えず、終了した前任の後に後任を置ける", () => {
  const database = new DatabaseSync(":memory:")
  migrate(database, (file) => file < TARGET)
  database.exec("PRAGMA foreign_keys = OFF")

  const insert = (type: string, id: string, attributes: object, from: string, to: string | null) =>
    database
      .prepare(
        `INSERT INTO company_resource_heads (organization_id, resource_type, resource_id, revision,
          organization_revision, state, effective_from, effective_to, attributes_json, updated_at)
         VALUES (?, ?, ?, 1, 1, 'active', ?, ?, ?, 0)`,
      )
      .run(organization, type, id, from, to, JSON.stringify(attributes))

  const office = { organizationalOfficeId: "office:lead" }
  const seat = { collectiveBodyId: "body:board", employeeId: "employee:first" }

  insert("office-assignment", "office:first", office, "2025-01-01", "2026-01-01")
  insert("collective-body-membership", "seat:first", seat, "2025-01-01", "2026-01-01")
  expect(() => insert("office-assignment", "office:second", office, "2026-01-01", null)).toThrow(
    /UNIQUE/,
  )

  const rows = () =>
    database
      .prepare("SELECT * FROM company_resource_heads ORDER BY resource_type, resource_id")
      .all()

  const before = rows()
  migrate(database, (file) => file === TARGET)

  expect(rows()).toEqual(before)
  insert("office-assignment", "office:second", office, "2026-01-01", null)
  insert("collective-body-membership", "seat:again", seat, "2026-01-01", null)
  expect(rows()).toHaveLength(before.length + 2)
})

import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { expect, test } from "vitest"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { execSql } from "@tests/system/exec-sql.test-support"
import { CORE_MIGRATIONS_DIRECTORY } from "@tests/system/core-migrations-directory.test-support"

test("担当者の識別子の移行は契約・割当と回収・索引・制約を保つ", async () => {
  const name = "0168_license_employees.sql"
  const read = (file: string) => readFileSync(join(CORE_MIGRATIONS_DIRECTORY, file), "utf8")
  const schema = readdirSync(CORE_MIGRATIONS_DIRECTORY)
    .filter((file) => file.endsWith(".sql") && file < name)
    .sort()
    .map(read)
    .join("\n")
  const db = await createLocalD1Database({ schema })
  const account = crypto.randomUUID()
  await db
    .prepare(
      "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES(?,'active',0,0,0)",
    )
    .bind(account)
    .run()
  const license = crypto.randomUUID()
  const assigned = crypto.randomUUID()
  const person = crypto.randomUUID()
  const insert = (
    id: string,
    revision: number,
    snapshot: Record<string, unknown>,
    subscription = false,
  ) =>
    db
      .prepare(
        subscription
          ? "INSERT INTO license_revisions VALUES(?,?,?,?,?,?,?)"
          : "INSERT INTO license_assignment_revisions VALUES(?,?,?,?,?,?,?)",
      )
      .bind(
        id,
        revision,
        account,
        crypto.randomUUID(),
        crypto.randomUUID(),
        "2026-01-01T00:00:00.000Z",
        JSON.stringify({ id, expected_revision: revision - 1, ...snapshot }),
      )
  const opened = {
    owner_id: person,
    seats: 1,
    status: "active",
    action: "register",
    name: "Service",
    unit: "seat",
    contract: null,
    renews_on: null,
  }
  const seat = {
    employee_id: person,
    assigned_on: "2025-01-01",
    assigned_by: person,
    license_id: license,
    revoked_on: null,
    revoked_by: null,
  }
  await db.batch([
    insert(license, 1, opened, true),
    insert(assigned, 1, seat),
    insert(assigned, 2, { ...seat, revoked_on: "2025-02-01", revoked_by: person }),
    insert(crypto.randomUUID(), 1, seat),
  ])
  const records = async () =>
    Promise.all(
      [
        "SELECT * FROM license_revisions ORDER BY record_id,revision",
        "SELECT * FROM license_assignment_revisions ORDER BY record_id,revision",
        "SELECT type,name FROM sqlite_master WHERE name LIKE 'license_%' ORDER BY name",
      ].map(async (sql) => (await db.prepare(sql).all()).results),
    )
  const previous = await records()
  await execSql(db, read(name))
  expect(await records()).toEqual(previous)
  await expect(
    insert(crypto.randomUUID(), 1, { ...seat, employee_id: "other" }).run(),
  ).rejects.toThrow(/license_seats_exhausted/)
  await expect(db.prepare("DELETE FROM license_revisions").run()).rejects.toThrow(
    /license_referenced/,
  )
  await expect(
    insert(crypto.randomUUID(), 1, { ...opened, owner_id: " " }, true).run(),
  ).rejects.toThrow(/CHECK/)
  const newId = crypto.randomUUID()
  await insert(newId, 1, { ...opened, owner_id: "employee-1" }, true).run()
  await insert(crypto.randomUUID(), 1, {
    ...seat,
    employee_id: "employee-2",
    assigned_by: "employee-1",
    license_id: newId,
  }).run()
  expect((await db.prepare("PRAGMA foreign_key_check").all()).results).toEqual([])
})

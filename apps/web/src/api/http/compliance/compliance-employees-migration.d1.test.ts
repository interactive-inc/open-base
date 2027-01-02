import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { expect, test } from "vitest"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { execSql } from "@tests/system/exec-sql.test-support"
import { CORE_MIGRATIONS_DIRECTORY } from "@tests/system/core-migrations-directory.test-support"

test("従業員の参照を移行しても事故の履歴、問い合わせと通報の索引、暗号化した版の変更制限を保つ", async () => {
  const name = "0173_compliance_employees.sql"
  const read = (file: string) => readFileSync(join(CORE_MIGRATIONS_DIRECTORY, file), "utf8")
  const schema = readdirSync(CORE_MIGRATIONS_DIRECTORY)
    .filter((file) => file.endsWith(".sql") && file < name)
    .sort()
    .map(read)
    .join("\n")
  const db = await createLocalD1Database({ schema })
  const actor = crypto.randomUUID()
  await db
    .prepare(
      "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES(?,'active',0,0,0)",
    )
    .bind(actor)
    .run()
  const objects = async () =>
    (
      await db
        .prepare(`SELECT name,sql FROM sqlite_master WHERE type IN ('trigger','index')
    AND tbl_name IN ('incident_revisions','inquiry_harassment_revisions','whistleblowing_designation_revisions','whistleblowing_exclusion_revisions') ORDER BY name`)
        .all()
    ).results
  const id = crypto.randomUUID()
  const write = (revision: number, employee: string) =>
    db
      .prepare("INSERT INTO incident_revisions VALUES (?,?,?,?,?,?,?)")
      .bind(
        id,
        revision,
        actor,
        crypto.randomUUID(),
        crypto.randomUUID(),
        "2026-04-01T00:00:00Z",
        JSON.stringify({
          id,
          expected_revision: revision - 1,
          title: "Incident",
          summary: "Incorrect address",
          kind: "mis_sending",
          status: "open",
          discovered_at: "2026-04-01T00:00:00Z",
          discoverer: { type: "text", description: "Report" },
          assignee_employee_id: employee,
          affected_records: [],
          affected_people: null,
          categories: {
            special_care: false,
            financial_damage: false,
            unlawful_purpose: false,
            over_thousand: false,
          },
          reason: "Assignment",
        }),
      )
      .run()
  const history = async () =>
    (await db.prepare("SELECT * FROM incident_revisions ORDER BY revision").all()).results
  const previous = await objects()
  expect(previous.length).toBeGreaterThan(20)
  await write(1, crypto.randomUUID())
  await write(2, crypto.randomUUID())
  const rows = await history()
  const employee = "EMP/1:社員"
  await expect(write(3, employee)).rejects.toThrow(/CHECK/)
  await execSql(db, read(name))
  expect(await objects()).toEqual(previous)
  expect(await history()).toEqual(rows)
  expect((await db.prepare("PRAGMA foreign_key_check").all()).results).toEqual([])
  await write(3, employee)
  await expect(write(4, "")).rejects.toThrow(/CHECK/)
  await expect(write(5, employee)).rejects.toThrow(/catalog_revision_conflict/)
  await expect(db.prepare("DELETE FROM incident_revisions").run()).rejects.toThrow(
    /catalog_revision_retained/,
  )
})

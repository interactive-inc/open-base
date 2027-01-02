import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { expect, test } from "vitest"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { execSql } from "@tests/system/exec-sql.test-support"
import { CORE_MIGRATIONS_DIRECTORY } from "@tests/system/core-migrations-directory.test-support"

test("告知の確認を引き継ぎ、組織で使う短い識別子も掲載時の対象者だけ確認できる", async () => {
  const name = "0169_announcement_employees.sql"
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
  const id = crypto.randomUUID()
  const employee = crypto.randomUUID()
  const draft = {
    id,
    expected_revision: 0,
    status: "draft",
    change: { type: "drafted" },
    title: "Notice",
    body: "Notice",
    audience: { type: "all" },
    requires_acknowledgment: true,
    ends_on: "2027-05-01",
  }
  const published = {
    ...draft,
    expected_revision: 1,
    status: "published",
    change: { type: "published" },
    published_on: "2027-04-01",
    content_revision: 2,
    recipients: [
      { employee_id: employee, account_id: account },
      { employee_id: "member-2", account_id: null },
    ],
  }
  const append = (version: typeof draft) =>
    db
      .prepare("INSERT INTO announcement_revisions VALUES(?,?,?,?,?,?,?)")
      .bind(
        id,
        version.expected_revision + 1,
        account,
        crypto.randomUUID(),
        crypto.randomUUID(),
        "2027-04-01T00:00:00Z",
        JSON.stringify(version),
      )
  const confirm = (person: string) =>
    db
      .prepare("INSERT INTO announcement_acknowledgments VALUES(?,2,?,?,?,?,?)")
      .bind(id, person, account, crypto.randomUUID(), crypto.randomUUID(), "2027-04-01T01:00:00Z")
      .run()
  await db.batch([append(draft), append(published)])
  await confirm(employee)
  await expect(confirm("member-2")).rejects.toThrow()
  await execSql(db, read(name))
  await confirm("member-2")
  expect(
    await db.prepare("SELECT count(*) AS n FROM announcement_acknowledgments").first("n"),
  ).toBe(2)
  await expect(confirm("unknown")).rejects.toThrow()
  await expect(confirm(employee)).rejects.toThrow()
  await expect(
    db.prepare("UPDATE announcement_acknowledgments SET employee_id=employee_id").run(),
  ).rejects.toThrow()
})

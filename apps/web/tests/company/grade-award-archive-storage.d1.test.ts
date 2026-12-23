import { expect, test } from "vitest"
import { execSql } from "@tests/system/exec-sql.test-support"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"

test("保全記録の所属・参照先と不変性をDBで強制し、元台帳がなくても原記録を保持する", async () => {
  const db = await createLocalD1Database()
  await execSql(
    db,
    `INSERT INTO company_employees (id, official_name, created_at, updated_at)
     VALUES ('9e174baf-3240-4253-9cba-16bc3e431cca', 'Employee', 0, 0);
     INSERT INTO system_accounts (id, status, token_version, created_at, updated_at)
     VALUES ('a63d1b89-54f5-4001-8ed7-f2077c91340d', 'active', 0, 0, 0);`,
  )
  const sourceJson = JSON.stringify({
    employeeId: "9e174baf-3240-4253-9cba-16bc3e431cca",
    organizationRevision: 8,
    awards: [],
  })
  const insert = () =>
    db
      .prepare(`INSERT INTO company_grade_award_archives
    (organization_id, command_id, employee_id, fingerprint, actor_account_id, reason, observed_on,
     observed_company_revision, snapshot_digest, source_json, recorded_at) VALUES
    ('${CompanyOrganizationIdValue.DEFAULT}', 'archive:one', '9e174baf-3240-4253-9cba-16bc3e431cca', ?1, 'a63d1b89-54f5-4001-8ed7-f2077c91340d', 'Preserve original records',
    '2030-01-01', 8, ?1, ?2, 1)`)
      .bind("a".repeat(64), sourceJson)
  await insert().run()
  for (const sql of [
    "UPDATE company_grade_award_archives SET reason = 'Changed'",
    "DELETE FROM company_grade_award_archives",
    "DELETE FROM company_employees",
    "DELETE FROM system_accounts",
  ]) {
    expect(
      await db
        .prepare(sql)
        .run()
        .catch((cause: unknown) => cause),
    ).toBeInstanceOf(Error)
  }
  expect(
    await insert()
      .run()
      .catch((cause: unknown) => cause),
  ).toBeInstanceOf(Error)
  expect(
    await db
      .prepare("SELECT source_json FROM company_grade_award_archives")
      .first<string>("source_json"),
  ).toBe(sourceJson)
})

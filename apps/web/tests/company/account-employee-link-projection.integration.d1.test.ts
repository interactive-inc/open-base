import { z } from "zod"
import { execSql } from "@tests/system/exec-sql.test-support"
import { expect, test } from "vitest"
import { createGovernanceTaskTestContext } from "@tests/company/governance-task.test-support"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"

async function legacyLinks(database: D1Database) {
  const rows = await database
    .prepare(
      "SELECT account_id, employee_id FROM company_account_employee_links ORDER BY account_id",
    )
    .all<{ account_id: string; employee_id: string }>()
  return rows.results.map((row) => `${row.account_id}=${row.employee_id}`)
}

test("公開したAccountと従業員の対応を手書きの挿入なしで対応表へ投影する", async () => {
  const c = await createGovernanceTaskTestContext()
  const published = c.resources
    .filter((resource) => resource.type === "account-employee-link")
    .map(
      (resource) =>
        `${z.string().parse(z.string().parse(z.string().parse(z.string().parse(resource.attributes.accountId))))}=${z.string().parse(z.string().parse(z.string().parse(z.string().parse(resource.attributes.employeeId))))}`,
    )
    .toSorted()

  expect(published.length).toBeGreaterThan(1)
  expect(await legacyLinks(c.database)).toEqual(published)
})

test("同じ対の再公開は対応表を変えず、別の相手への付け替えは全体を中断する", async () => {
  const c = await createGovernanceTaskTestContext()
  const links = c.resources.filter((resource) => resource.type === "account-employee-link")
  const first = links[0]
  const second = links[1]
  if (first === undefined || second === undefined) {
    throw new Error("link fixtures are missing")
  }
  const before = await legacyLinks(c.database)

  await c.write([{ ...first, revision: 2 }])
  expect(await legacyLinks(c.database)).toEqual(before)

  await execSql(c.database, "DROP TRIGGER company_account_employee_resource_owner_guard")
  const revision = await c.database
    .prepare(
      `SELECT revision FROM company_organizations WHERE id = '${CompanyOrganizationIdValue.DEFAULT}'`,
    )
    .first<number>("revision")
  await expect(
    c.write([
      {
        ...first,
        revision: 3,
        attributes: { ...first.attributes, employeeId: second.attributes.employeeId },
      },
    ]),
  ).rejects.toThrow()
  expect(await legacyLinks(c.database)).toEqual(before)
  expect(
    await c.database
      .prepare(
        `SELECT revision FROM company_organizations WHERE id = '${CompanyOrganizationIdValue.DEFAULT}'`,
      )
      .first<number>("revision"),
  ).toBe(revision)
})

test("公開していない対応は旧来の対応として期間表に残し、本人の照会で全履歴を走査しない", async () => {
  const c = await createGovernanceTaskTestContext()
  const accountId = "2f6d8a1c-4b3e-4c5d-9e7f-8a9b0c1d2e3f"
  const employeeId = "5a4b3c2d-1e0f-4a9b-8c7d-6e5f4a3b2c1d"
  await execSql(
    c.database,
    `INSERT INTO system_accounts (id, status, token_version, created_at, updated_at)
       VALUES ('${accountId}', 'active', 0, 0, 0);
     INSERT INTO company_employees (id, official_name, created_at, updated_at)
       VALUES ('${employeeId}', 'Legacy Person', 0, 0);
     INSERT INTO company_account_employee_links (account_id, employee_id)
       VALUES ('${accountId}', '${employeeId}');`,
  )

  expect(
    (
      await c.database
        .prepare(
          `SELECT account_id, starts_on, ends_on FROM company_account_employee_link_periods
           WHERE source = 'legacy'`,
        )
        .all()
    ).results,
  ).toEqual([{ account_id: accountId, starts_on: null, ends_on: null }])
  for (const [column, value] of [
    ["account_id", accountId],
    ["employee_id", employeeId],
  ]) {
    const plan = await c.database
      .prepare(
        `EXPLAIN QUERY PLAN SELECT account_id, employee_id
         FROM company_account_employee_link_periods WHERE ${column} = ?1
           AND (starts_on IS NULL OR starts_on <= '2030-01-01')
           AND (ends_on IS NULL OR '2030-01-01' < ends_on)`,
      )
      .bind(value)
      .all<{ detail: string }>()
    expect(plan.results.some((row) => /^SCAN (resource|latest|later)\b/.test(row.detail))).toBe(
      false,
    )
  }
})

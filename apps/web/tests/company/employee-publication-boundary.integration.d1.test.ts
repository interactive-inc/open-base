import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import {
  createUnpublishedEmployeeFixture,
  unpublishedEmployeeId,
} from "@tests/company/unpublished-employee.test-support"
import { execSql } from "@tests/system/exec-sql.test-support"
import { expect, test } from "vitest"
import { z } from "zod"

test("公開履歴へ接続した従業員の本人連絡先、復職・退職・再入社、公開雇用更新が同じ履歴へ続く", async () => {
  const f = await createUnpublishedEmployeeFixture()
  await f.publish()
  const profile = z
    .object({
      profile: z.object({
        employeeId: z.string(),
        organizationRevision: z.number(),
        personRevision: z.number(),
        effectiveOn: z.string(),
      }),
    })
    .parse(await (await f.app.request("/company/my-profile", {}, f.environment)).json()).profile
  const phone = await f.app.request(
    "/company/my-profile",
    {
      method: "PUT",
      headers: { "content-type": "application/json", "idempotency-key": "published-phone" },
      body: JSON.stringify({ profile, reason: "Confirmed phone", phone: "010-1234-5678" }),
    },
    f.environment,
  )
  expect(phone.status).toBe(200)
  expect(
    await f.personnel(
      {
        kind: "returned",
        employeeCode: "LEDGER-001",
        eventOn: CalendarDateValue.restore("2026-09-07"),
      },
      "published-resume",
    ),
  ).toMatchObject({ replayed: false })
  expect(
    await f.personnel(
      {
        kind: "retired",
        employeeCode: "LEDGER-001",
        retirementOn: CalendarDateValue.restore("2026-09-30"),
      },
      "published-retire",
    ),
  ).toMatchObject({ replayed: false })
  expect(
    await f.personnel(
      {
        kind: "rehire",
        employeeCode: "LEDGER-001",
        eventOn: CalendarDateValue.restore("2026-11-01"),
        employmentType: "FULL_TIME",
      },
      "published-rehire",
    ),
  ).toMatchObject({ replayed: false })
  const newContract = await f.database
    .prepare(
      "SELECT id FROM company_employments WHERE id <> 'decda03c-f38d-4899-9a9d-30a36ca6fc5e'",
    )
    .first<string>("id")
  const revision = await f.database
    .prepare(
      `SELECT revision FROM company_organizations WHERE id = '${CompanyOrganizationIdValue.DEFAULT}'`,
    )
    .first<number>("revision")
  const write = await f.app.request(
    "/company/employments",
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-company-organization-id": CompanyOrganizationIdValue.DEFAULT,
        "if-match": `"${revision}"`,
        "idempotency-key": "published-public",
      },
      body: JSON.stringify({
        reason: "Confirmed future leave",
        resources: [
          {
            organizationId: CompanyOrganizationIdValue.DEFAULT,
            type: "employment",
            id: newContract,
            revision: 2,
            state: "active",
            effectiveFrom: "2026-12-01",
            effectiveTo: null,
            attributes: {
              employeeId: unpublishedEmployeeId,
              employmentType: "FULL_TIME",
              status: "ON_LEAVE",
            },
          },
        ],
      }),
    },
    f.environment,
  )
  expect(write.status).toBe(201)
  expect(
    await f.database
      .prepare(
        "SELECT resource_revision FROM company_workforce_resource_bindings WHERE resource_id = ?1",
      )
      .bind(newContract)
      .first<number>("resource_revision"),
  ).toBe(2)
})

test("完了を記録した会社では、公開履歴へ未接続の従業員への発令を拒否する", async () => {
  const f = await createUnpublishedEmployeeFixture()
  // 未接続の従業員が残る記録済みの状態は通常の経路では作れないので、DBの検査だけを外して作る。
  await execSql(
    f.database,
    `DROP TRIGGER company_workforce_connection_completions_requires_connection;
    INSERT INTO company_workforce_connection_completions
    (organization_id, command_id, actor_account_id, reason, employee_count, employment_count, completed_at)
    VALUES ('${CompanyOrganizationIdValue.DEFAULT}', 'completion-test', '7a0b75ec-d7b9-4f49-b023-432c8f109a40', 'Test', 1, 1, 0);`,
  )
  const rejected = await f.personnel(
    {
      kind: "returned",
      employeeCode: "LEDGER-001",
      eventOn: CalendarDateValue.restore("2026-08-20"),
    },
    "unconnected-return",
  )
  expect(rejected).toBeInstanceOf(Error)
  expect(rejected).toMatchObject({ code: "unconnected_employee" })
})

test("完了を記録していない会社では、公開履歴へ未接続の従業員へも発令できる", async () => {
  const f = await createUnpublishedEmployeeFixture()
  expect(
    await f.personnel(
      {
        kind: "returned",
        employeeCode: "LEDGER-001",
        eventOn: CalendarDateValue.restore("2026-08-20"),
      },
      "unconnected-return",
    ),
  ).toMatchObject({ replayed: false })
  expect(
    await f.database
      .prepare("SELECT count(*) AS total FROM company_workforce_resource_bindings")
      .first<number>("total"),
  ).toBe(0)
})

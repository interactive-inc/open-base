import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import {
  createRegisteredEmployeeFixture,
  registeredEmployeeId,
} from "@tests/company/registered-employee.test-support"
import { expect, test } from "vitest"
import { z } from "zod"

test("本人連絡先、復職・退職・再入社、公開APIの雇用の更新が、同じ従業員の履歴へ続く", async () => {
  const f = await createRegisteredEmployeeFixture()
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
      "SELECT resource_id AS id FROM company_resource_heads WHERE resource_type = 'employment' AND resource_id <> 'decda03c-f38d-4899-9a9d-30a36ca6fc5e'",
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
              employeeId: registeredEmployeeId,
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
        "SELECT revision FROM company_resource_heads WHERE resource_type = 'employment' AND resource_id = ?1",
      )
      .bind(newContract)
      .first<number>("revision"),
  ).toBe(2)
})

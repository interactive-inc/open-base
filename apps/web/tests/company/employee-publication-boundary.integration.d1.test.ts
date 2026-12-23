import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import {
  createUnpublishedEmployeeFixture,
  unpublishedEmployeeId,
} from "@tests/company/unpublished-employee.test-support"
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

test("公開履歴へ未接続の従業員への発令は、何も保存せずに拒否する", async () => {
  const f = await createUnpublishedEmployeeFixture()
  const actions = () =>
    f.database.prepare("SELECT count(*) AS total FROM company_personnel_actions").first("total")
  const before = await actions()
  expect(
    await f.personnel(
      {
        kind: "returned",
        employeeCode: "LEDGER-001",
        eventOn: CalendarDateValue.restore("2026-08-20"),
      },
      "unconnected-return",
    ),
  ).toMatchObject({ code: "unconnected_employee" })
  expect(await actions()).toBe(before)
})

import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import type { CompanyResourceDraft } from "@open-base/core/company/revision/domain/values/company-resource-draft.value"
import { RevisionFixture } from "@open-base/core/company/revision/test/revision-fixture.test-support"
import { publishCompanyRoot } from "@tests/company/publish-company-root.test-support"
import {
  createRegisteredEmployeeFixture,
  registeredEmployeeId,
} from "@tests/company/registered-employee.test-support"
import { testLiteralId } from "@tests/system/system-test-id.test-support"
import { expect, test } from "vitest"
import { z } from "zod"

const department = testLiteralId("department")
const employmentId = "decda03c-f38d-4899-9a9d-30a36ca6fc5e"

const observedSchema = z.object({ organization_revision: z.number(), as_of: z.string() })

function record(
  type: CompanyResourceDraft["type"],
  id: string,
  attributes: CompanyResourceDraft["attributes"],
  startsOn: string,
  endsOn: string | null,
): CompanyResourceDraft {
  return {
    organizationId: CompanyOrganizationIdValue.DEFAULT,
    type,
    id: testLiteralId(id),
    revision: 1,
    state: "active",
    effectiveFrom: CalendarDateValue.restore(startsOn),
    effectiveTo: endsOn === null ? null : CalendarDateValue.restore(endsOn),
    attributes,
  }
}

const unit = (
  id: string,
  code: string,
  parentOrganizationUnitId: string,
  startsOn: string,
  endsOn: string | null,
) =>
  record(
    "organization-unit",
    `${id}-period`,
    {
      organizationUnitId: testLiteralId(id),
      code,
      officialName: code,
      kind: "DEPARTMENT",
      parentOrganizationUnitId,
    },
    startsOn,
    endsOn,
  )

const child = (endsOn: string | null) => unit("child", "CHILD", department, "2024-04-01", endsOn)

const assignment = (endsOn: string | null) =>
  record(
    "assignment",
    "assignment",
    {
      employeeId: registeredEmployeeId,
      employmentId,
      organizationUnitId: department,
      assignmentType: "PRIMARY",
      positionTitle: null,
    },
    "2024-04-01",
    endsOn,
  )

/** 会社営業日は 2026-09-07。 */
async function deleteDepartment(startsOn: string, others: ReadonlyArray<CompanyResourceDraft>) {
  const f = await createRegisteredEmployeeFixture()
  const root = await publishCompanyRoot(f.database, {
    actorAccountId: f.actor.accountId,
    recordedAt: f.clock.now.getTime(),
  })
  const change = CompanyChangeValue.create({
    commandId: "department",
    expectedRevision: 2,
    actorAccountId: f.actor.accountId,
    recordedAt: f.clock.now.getTime(),
    reason: "Confirmed department",
    resources: [
      unit("department", "DEPARTMENT", root.organizationUnitId, startsOn, null),
      ...others,
    ],
  })
  if (change instanceof Error) {
    throw change
  }
  expect(await new RevisionFixture({ database: f.database }).write(change)).toMatchObject({
    kind: "applied",
  })
  const path = "/company/organization-units/DEPARTMENT"
  const observed = observedSchema.parse(await (await f.app.request(path, {}, f.environment)).json())
  const response = await f.app.request(
    path,
    {
      method: "DELETE",
      headers: {
        "content-type": "application/json",
        "idempotency-key": testLiteralId("delete-operation"),
      },
      body: JSON.stringify({
        expected_organization_revision: observed.organization_revision,
        expected_as_of: observed.as_of,
      }),
    },
    f.environment,
  )
  const head = await f.database
    .prepare(
      `SELECT revision, state, effective_from AS startsOn, effective_to AS endsOn
        FROM company_resource_heads WHERE resource_id = ?1`,
    )
    .bind(testLiteralId("department-period"))
    .first()
  return { response, head }
}

test.each([
  { name: "所属", others: [assignment("2025-04-01")] },
  { name: "子組織", others: [child("2025-04-01")] },
])("過去の$nameだけが残る部署は、会社営業日で終える", async (scenario) => {
  const { response, head } = await deleteDepartment("2024-04-01", scenario.others)
  expect(response.status).toBe(204)
  expect(head).toEqual({
    revision: 2,
    state: "active",
    startsOn: "2024-04-01",
    endsOn: "2026-09-07",
  })
})

test.each([
  { name: "所属", others: [assignment(null)] },
  { name: "子組織", others: [child(null)] },
])("現在の$nameが残る部署は、廃止を断って何も変えない", async (scenario) => {
  const { response, head } = await deleteDepartment("2024-04-01", scenario.others)
  expect(response.status).toBe(422)
  expect(await response.json()).toMatchObject({ code: "invalid_change" })
  expect(head).toMatchObject({ revision: 1, state: "active", endsOn: null })
})

test("会社営業日に始まった部署は、終えずに取り消す", async () => {
  const { response, head } = await deleteDepartment("2026-09-07", [])
  expect(response.status).toBe(204)
  expect(head).toMatchObject({ revision: 2, state: "void", startsOn: "2026-09-07" })
})

import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyIdValue } from "@open-base/core/company/kernel/domain/values/company-id.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { WorkforceDayValue } from "@open-base/core/company/organization/domain/values/workforce-day.value"
import { ReadWorkforceDay } from "@open-base/core/company/organization/interface/queries/read-workforce-day"
import { createContext } from "@open-base/core/lib/database/create-context"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { expect, test } from "vitest"

test("千人を超える会社の一日を、人数によらない問い合わせの回数で読む", async () => {
  let reading = false
  let queries = 0
  const database = await createLocalD1Database({
    onQuery: () => {
      if (reading) {
        queries += 1
      }
    },
  })
  const people = Array.from({ length: 1001 }, (_, index) => ({
    accountId: CompanyIdValue.derive("test-account", `workforce-${index}`),
    employeeId: CompanyIdValue.derive("test-employee", `workforce-${index}`),
    linkId: CompanyIdValue.derive("account-link", `workforce-${index}`),
  }))
  const resources = people.flatMap((person) => [
    {
      type: "person",
      id: `person:${person.employeeId}`,
      attributes: { officialName: "Member" },
    },
    {
      type: "employee",
      id: person.employeeId,
      attributes: { personId: `person:${person.employeeId}` },
    },
    {
      type: "account-employee-link",
      id: person.linkId,
      attributes: { accountId: person.accountId, employeeId: person.employeeId },
    },
  ])
  await database.batch([
    database
      .prepare(`INSERT INTO company_employees (id, name, created_at, updated_at)
        SELECT json_extract(value, '$.employeeId'), 'Member', 0, 0 FROM json_each(?1)`)
      .bind(JSON.stringify(people)),
    database
      .prepare(`INSERT INTO company_resource_revisions
          (organization_id, resource_type, resource_id, revision, organization_revision,
           state, effective_from, attributes_json, command_id, actor_account_id, reason, recorded_at)
        SELECT ?2, json_extract(value, '$.type'), json_extract(value, '$.id'), 1, 1, 'active', '2020-01-01',
          json_extract(value, '$.attributes'), 'test:workforce', 'system:test', 'Confirmed test records', 0
        FROM json_each(?1)`)
      .bind(JSON.stringify(resources), CompanyOrganizationIdValue.DEFAULT),
    database.prepare(`INSERT INTO company_resource_heads
        (organization_id, resource_type, resource_id, revision, organization_revision,
         state, effective_from, effective_to, attributes_json, updated_at)
      SELECT organization_id, resource_type, resource_id, revision, organization_revision,
        state, effective_from, effective_to, attributes_json, recorded_at
      FROM company_resource_revisions WHERE command_id = 'test:workforce'`),
  ])
  reading = true
  const day = await new ReadWorkforceDay(createContext(database)).execute({
    asOf: CalendarDateValue.restore("2030-01-01"),
  })
  // 失敗した読取の原因をそのまま出し、CIでだけ起きる失敗も原因から追えるようにする。
  if (!(day instanceof WorkforceDayValue)) {
    throw day
  }
  expect(day.employees).toHaveLength(1001)
  expect(day.accountLinks).toHaveLength(1001)
  expect(queries).toBeLessThanOrEqual(5)
  // 千人分の記録を作るため、CI では既定の 5 秒を超えることがある。
}, 30_000)

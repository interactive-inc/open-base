import { ConflictError } from "@open-base/core/lib/errors"
import { AnnouncementAudienceAdapter } from "@open-base/core/knowledge/announcement/infrastructure/adapters/announcement-audience.adapter"
import { expect, test } from "vitest"
import { createCompanyAssignmentResourceTestContext } from "@/lib/company/test/company-assignment-resource.test-support"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"

test("対象者を、掲載する日の主務の組織とアカウントの対応から Company の公開操作で解決する", async () => {
  const f = await createCompanyAssignmentResourceTestContext()
  await f.initializeAssignment()
  const team = "0190005f-0000-7000-8000-3e026079e0b5"
  const adapter = new AnnouncementAudienceAdapter(f.context)
  const resolve =
    (date: string) => (audience: Parameters<AnnouncementAudienceAdapter["resolve"]>[0]) =>
      adapter.resolve(audience, CalendarDateValue.restore(date))
  const assigned = f.people[0]!
  expect(
    await resolve("2030-03-01")({ type: "organization_units", organization_unit_ids: [team] }),
  ).toEqual([{ employee_id: assigned.employeeId, account_id: assigned.accountId }])
  // 所属の始まる前の日には、同じ組織を指定しても誰も当たらない。
  const empty = await resolve("2029-12-31")({
    type: "organization_units",
    organization_unit_ids: [team],
  })
  expect(empty).toBeInstanceOf(ConflictError)
  expect(empty).toMatchObject({ code: "announcement_audience_empty" })
  const everyone = await resolve("2030-03-01")({ type: "all" })
  expect(everyone).toHaveLength(f.people.length)
  expect(everyone).toEqual(
    [...f.people]
      .sort((a, b) => a.employeeId.localeCompare(b.employeeId))
      .map((person) => ({ employee_id: person.employeeId, account_id: person.accountId })),
  )
  const unavailable = await resolve("2030-03-01")({
    type: "employees",
    employee_ids: [assigned.employeeId, crypto.randomUUID()],
  })
  expect(unavailable).toBeInstanceOf(ConflictError)
  expect(unavailable).toMatchObject({ code: "announcement_audience_unavailable" })
})

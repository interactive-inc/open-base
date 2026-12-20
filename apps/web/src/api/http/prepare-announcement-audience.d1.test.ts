import { expect, test } from "vitest"
import { createCompanyAssignmentResourceTestContext } from "@/lib/company/test/company-assignment-resource.test-support"
import { prepareAnnouncementAudience } from "@/api/http/prepare-announcement-audience"
import { restoreCalendarDate } from "@open-base/core/company/kernel/domain/definitions/restore-calendar-date.definition"

test("対象者を、掲載する日の主務の組織とアカウントの対応から Company の公開操作で解決する", async () => {
  const f = await createCompanyAssignmentResourceTestContext()
  await f.initializeAssignment()
  const team = "0190005f-0000-7000-8000-3e026079e0b5"
  const resolve = (date: string) =>
    prepareAnnouncementAudience({ env: f.context.env }, restoreCalendarDate(date))
  const assigned = f.people[0]!
  expect(
    await resolve("2030-03-01")({ type: "organization_units", organization_unit_ids: [team] }),
  ).toEqual([{ employee_id: assigned.employeeId, account_id: assigned.accountId }])
  // 所属の始まる前の日には、同じ組織を指定しても誰も当たらない。
  expect(
    await resolve("2029-12-31")({ type: "organization_units", organization_unit_ids: [team] }),
  ).toBe("announcement_audience_empty")
  const everyone = await resolve("2030-03-01")({ type: "all" })
  expect(everyone).toHaveLength(f.people.length)
  expect(everyone).toEqual(
    [...f.people]
      .sort((a, b) => a.employeeId.localeCompare(b.employeeId))
      .map((person) => ({ employee_id: person.employeeId, account_id: person.accountId })),
  )
  expect(
    await resolve("2030-03-01")({
      type: "employees",
      employee_ids: [assigned.employeeId, crypto.randomUUID()],
    }),
  ).toBe("announcement_audience_unavailable")
})

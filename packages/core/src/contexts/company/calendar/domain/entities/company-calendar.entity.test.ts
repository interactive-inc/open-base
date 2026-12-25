import { expect, test } from "vitest"
import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { CalendarRevisionConflictError } from "@open-base/core/company/calendar/domain/errors"
import { CompanyCalendarEntity } from "@open-base/core/company/calendar/domain/entities/company-calendar.entity"
import { CompanyCalendarChangeValue } from "@open-base/core/company/calendar/domain/values/company-calendar-change.value"

const change = (extra: Partial<ConstructorParameters<typeof CompanyCalendarChangeValue>[0]>) =>
  new CompanyCalendarChangeValue({
    id: "00000000-0000-4000-8000-00000000000a",
    expected_revision: 0,
    year: 2027,
    closed_weekdays: [0, 6],
    days: [],
    ...extra,
  })

test("曜日と日は直せ、年は変えない", () => {
  const calendar = CompanyCalendarEntity.open(change({}))
  if (calendar instanceof ApplicationError) {
    throw calendar
  }
  expect(calendar.change(change({ expected_revision: 1, closed_weekdays: [0] }))).toMatchObject({
    revision: 2,
    version: { closed_weekdays: [0] },
  })
  expect(calendar.change(change({ expected_revision: 1, year: 2028 }))).toMatchObject({
    constructor: ConflictError,
    code: "calendar_year_fixed",
  })
  for (const refused of [
    CompanyCalendarEntity.open(change({ expected_revision: 1 })),
    calendar.change(change({})),
  ]) {
    expect(refused).toMatchObject({
      constructor: CalendarRevisionConflictError,
      code: "calendar_revision_conflict",
    })
  }
})
